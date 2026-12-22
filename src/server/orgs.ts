import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { slugify } from "@/domain/text";
import type { FeeStatus, MemberRole, OrgType } from "@/generated/prisma/client";
import { createStages } from "./applications";
import { audit } from "./audit";
import { requireFeature, requireWithin, startTrial, type Entitlements } from "./billing";
import { db } from "./db";
import { appUrl } from "./env";
import { AppError, notFound } from "./errors";
import { sendMail } from "./notify";
import { getSettings } from "./settings";

type Actor = { id: string; email: string; name: string };
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const t = (n: number) => z.string().trim().max(n).default("");
const link = z.union([z.literal(""), z.url({ protocol: /^https?$/, error: "Enter a full link starting with https://" })]).default("");

export const orgInput = z.object({ name: z.string().trim().min(2, "Enter the organisation name").max(120), industry: t(80), size: t(40), website: link, countryCode: z.string().length(2, "Choose a country"), city: t(80), about: t(4000) });

export async function onboard(user: Actor & { role: string | null }, o: { kind: "CANDIDATE" | OrgType; countryCode: string; orgName?: string }) {
  if (user.role) throw new AppError("Your account is already set up.");
  if (!(await db.country.count({ where: { code: o.countryCode, active: true } }))) throw new AppError("Choose your country.");
  const cfg = await getSettings();
  await db.$transaction(async (tx) => {
    const claimed = await tx.user.updateMany({ where: { id: user.id, role: null }, data: { role: o.kind === "CANDIDATE" ? "CANDIDATE" : "EMPLOYER", countryCode: o.countryCode } });
    if (!claimed.count) throw new AppError("Your account is already set up.");
    if (o.kind === "CANDIDATE") return void (await tx.candidateProfile.create({ data: { userId: user.id, countryCode: o.countryCode } }));
    const { name } = orgInput.pick({ name: true }).parse({ name: o.orgName ?? "" });
    const org = await tx.organization.create({ data: { type: o.kind, name, slug: `${slugify(name)}-${randomBytes(3).toString("hex")}`, countryCode: o.countryCode, members: { create: { userId: user.id, role: "OWNER" } } } });
    await createStages(org.id, tx);
    await startTrial(org.id, o.kind === "AGENCY" ? "agency" : "employer-pro", cfg.trialDays, tx);
  });
}

export async function requestVerification(actor: Actor, orgId: string, o: { registrationNumber: string; note: string }) {
  if (o.registrationNumber.trim().length < 3) throw new AppError("Enter your company registration number.");
  const r = await db.organization.updateMany({ where: { id: orgId, verification: { in: ["UNVERIFIED", "REJECTED"] } }, data: { verification: "PENDING", registrationNumber: o.registrationNumber.trim().slice(0, 80), verificationNote: o.note.trim().slice(0, 1000), verificationReason: "" } });
  if (!r.count) throw new AppError("Verification is already in progress or complete.");
  await audit(actor, "org.verification_requested", orgId);
}

export async function invite(actor: Actor, org: { id: string; name: string }, ent: Entitlements, email: string, role: MemberRole) {
  if (role === "OWNER") throw new AppError("Invite as admin first, then transfer ownership.");
  const mail = z.email("Enter a valid email address").parse(email.trim().toLowerCase());
  const token = randomBytes(24).toString("base64url");
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "Organization" WHERE "id" = ${org.id} FOR UPDATE`;
    await tx.orgInvite.deleteMany({ where: { orgId: org.id, email: mail, acceptedAt: null } });
    const [m, p] = await Promise.all([tx.orgMember.count({ where: { orgId: org.id } }), tx.orgInvite.count({ where: { orgId: org.id, acceptedAt: null, expiresAt: { gt: new Date() } } })]);
    requireWithin(ent, "seats", m + p, "team members");
    await tx.orgInvite.create({ data: { orgId: org.id, email: mail, role, tokenHash: sha(token), expiresAt: new Date(Date.now() + 7 * 86_400_000) } });
  });
  const url = `${appUrl()}/invite/${token}`;
  const emailed = await sendMail({ to: mail, subject: `Join ${org.name} on AI Talent Africa`, text: `${actor.name} invited you to join ${org.name}.\n\nAccept within 7 days:\n${url}` });
  await audit(actor, "org.member_invited", org.id, { email: mail, role });
  return { url, emailed };
}

export const findInvite = (token: string) => db.orgInvite.findFirst({ where: { tokenHash: sha(token), acceptedAt: null, expiresAt: { gt: new Date() } }, include: { org: { select: { id: true, name: true } } } });

export async function acceptInvite(user: Actor & { role: string | null }, token: string) {
  const inv = await findInvite(token);
  if (!inv) throw new AppError("This invitation has expired or was already used.");
  if (inv.email !== user.email.toLowerCase()) throw new AppError(`This invitation was sent to ${inv.email}. Sign in with that address.`);
  if (user.role) throw new AppError("This account is already set up for something else. Register with a different email address to join a team.");
  await db.$transaction(async (tx) => {
    const c = await tx.orgInvite.updateMany({ where: { id: inv.id, acceptedAt: null }, data: { acceptedAt: new Date() } });
    if (!c.count) throw new AppError("This invitation was already used.");
    await tx.user.update({ where: { id: user.id }, data: { role: "EMPLOYER" } });
    await tx.orgMember.create({ data: { orgId: inv.orgId, userId: user.id, role: inv.role } });
  });
  await audit(user, "org.member_joined", inv.orgId);
}

export async function changeMember(actor: Actor, orgId: string, memberId: string, role: MemberRole | "REMOVE") {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "Organization" WHERE "id" = ${orgId} FOR UPDATE`;
    const m = await tx.orgMember.findFirst({ where: { id: memberId, orgId } });
    if (!m) throw notFound("Team member");
    const me = await tx.orgMember.findFirst({ where: { orgId, userId: actor.id } });
    if ((m.role === "OWNER" || role === "OWNER") && me?.role !== "OWNER") throw new AppError("Only an owner can change ownership.", "forbidden");
    if (m.role === "OWNER" && role !== "OWNER" && (await tx.orgMember.count({ where: { orgId, role: "OWNER" } })) === 1) throw new AppError("An organisation needs at least one owner.");
    if (role === "REMOVE") {
      await tx.orgMember.delete({ where: { id: memberId } });
      // Free the account to be set up again.
      await tx.user.update({ where: { id: m.userId }, data: { role: null } });
    } else await tx.orgMember.update({ where: { id: memberId }, data: { role } });
  });
  await audit(actor, "org.member_changed", orgId, { memberId, role });
}

export async function addDepartment(orgId: string, ent: Entitlements, name: string) {
  const n = name.trim().slice(0, 60);
  if (!n) throw new AppError("Enter a department name.");
  requireWithin(ent, "departments", await db.department.count({ where: { orgId } }), "departments");
  if (await db.department.count({ where: { orgId, name: { equals: n, mode: "insensitive" } } })) throw new AppError("That department already exists.");
  await db.department.create({ data: { orgId, name: n } });
}

export async function createApiKey(actor: Actor, orgId: string, ent: Entitlements, name: string) {
  requireFeature(ent, "apiAccess", "API access");
  if ((await db.apiKey.count({ where: { orgId, revokedAt: null } })) >= 10) throw new AppError("Revoke an existing key first.");
  const key = `ata_live_${randomBytes(24).toString("base64url")}`;
  await db.apiKey.create({ data: { orgId, name: name.trim().slice(0, 60) || "API key", prefix: key.slice(0, 14), keyHash: sha(key) } });
  await audit(actor, "org.api_key_created", orgId);
  return key;
}
export async function orgFromApiKey(header: string | null) {
  const key = header?.match(/^Bearer (ata_live_\S+)$/)?.[1];
  if (!key) return null;
  const k = await db.apiKey.findFirst({ where: { keyHash: sha(key), revokedAt: null, org: { status: "ACTIVE" } } });
  if (k) await db.apiKey.update({ where: { id: k.id }, data: { lastUsedAt: new Date() } });
  return k;
}

// ───────────── Agency workspace ─────────────
export const clientInput = z.object({ name: z.string().trim().min(2, "Enter the client name").max(120), contactName: t(120), contactEmail: z.union([z.literal(""), z.email("Enter a valid email address")]).default(""), industry: t(80), notes: t(2000), feePercent: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().min(0).max(100).nullable()), active: z.stringbool().default(true) });

export async function saveClient(orgId: string, ent: Entitlements, raw: unknown, id?: string) {
  const data = clientInput.parse(raw);
  if (id) {
    if (!(await db.agencyClient.updateMany({ where: { id, orgId }, data })).count) throw notFound("Client");
    return;
  }
  requireWithin(ent, "clients", await db.agencyClient.count({ where: { orgId, active: true } }), "clients");
  await db.agencyClient.create({ data: { ...data, orgId } });
}

export const placementInput = z.object({ startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a start date").transform((d) => new Date(`${d}T00:00:00Z`)), salary: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().min(0).nullable()), currency: z.string().length(3), feeAmount: z.coerce.number().int("Use a whole number").min(0), notes: t(1000) });

/** Records the outcome of a hire a recruiter has already made. */
export async function recordPlacement(orgId: string, applicationId: string, raw: unknown) {
  const v = placementInput.parse(raw);
  const a = await db.application.findFirst({ where: { id: applicationId, job: { orgId }, stage: { kind: "HIRED" } }, include: { job: true, profile: { include: { user: true } }, placement: true } });
  if (!a) throw new AppError("Move the candidate to Hired before recording a placement.");
  if (a.placement) throw new AppError("This placement is already recorded.");
  return db.placement.create({ data: { ...v, orgId, applicationId, jobId: a.jobId, clientId: a.job.clientId, candidateName: a.profile.user.name, roleTitle: a.job.title } });
}
export async function setFeeStatus(orgId: string, id: string, feeStatus: FeeStatus) {
  if (!(await db.placement.updateMany({ where: { id, orgId }, data: { feeStatus } })).count) throw notFound("Placement");
}
