import { z } from "zod";
import { limitsSchema } from "@/domain/billing";
import { weightsSchema } from "@/domain/matching";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "./audit";
import { settle } from "./billing";
import { db } from "./db";
import { AppError, notFound } from "./errors";
import { notify, orgRecipients } from "./notify";
import { GATEWAYS } from "./payments";
import { settingsSchema } from "./settings";

type Actor = { id: string; email: string };

export async function setUserStatus(admin: Actor, id: string, suspend: boolean, reason: string) {
  const u = await db.user.findUnique({ where: { id } });
  if (!u) throw notFound("User");
  if (u.role === "ADMIN") throw new AppError("Administrator accounts cannot be suspended here.");
  await db.$transaction([db.user.update({ where: { id }, data: { status: suspend ? "SUSPENDED" : "ACTIVE" } }), ...(suspend ? [db.session.deleteMany({ where: { userId: id } })] : [])]);
  await audit(admin, suspend ? "user.suspended" : "user.restored", id, { reason });
}

/** Suspending an organisation hides its jobs everywhere at once because every public query checks org status. */
export async function setOrgStatus(admin: Actor, id: string, suspend: boolean, reason: string) {
  const o = await db.organization.update({ where: { id }, data: { status: suspend ? "SUSPENDED" : "ACTIVE" } }).catch(() => { throw notFound("Organisation"); });
  await audit(admin, suspend ? "org.suspended" : "org.restored", id, { reason });
  await notify(await orgRecipients(id, ["OWNER"]), { type: "account", title: suspend ? `${o.name} has been suspended` : `${o.name} has been restored`, body: reason, link: "/support" });
}

export async function decideVerification(admin: Actor, id: string, approve: boolean, reason: string) {
  if (!approve && !reason.trim()) throw new AppError("Give a reason so the employer knows what to fix.");
  const r = await db.organization.updateMany({ where: { id, verification: approve ? { not: "VERIFIED" } : { in: ["PENDING", "VERIFIED"] } }, data: { verification: approve ? "VERIFIED" : "REJECTED", verificationReason: reason } });
  if (!r.count) throw new AppError("This request was already decided.");
  await audit(admin, approve ? "org.verified" : "org.verification_declined", id, { reason });
  await notify(await orgRecipients(id, ["OWNER", "ADMIN"]), { type: "account", title: approve ? "Your organisation is verified" : "Verification was declined", body: reason, link: "/employer/company" });
}

export async function resolveReport(admin: Actor, id: string, action: "ACTIONED" | "DISMISSED", resolution: string) {
  const r = await db.report.update({ where: { id }, data: { status: action, resolution, resolvedAt: new Date() } });
  await audit(admin, "report.resolved", id, { action, resolution });
  if (r.reporterId) await notify(r.reporterId, { type: "report", title: "We reviewed your report", body: action === "ACTIONED" ? "Thank you. We have taken action." : "Thank you. We did not find a breach of our rules this time." });
}

export async function savePlan(admin: Actor, code: string, raw: Record<string, unknown>) {
  const cents = z.coerce.number().min(0).max(1_000_000).transform((v) => Math.round(v * 100));
  const v = z.object({ name: z.string().trim().min(2).max(60), tagline: z.string().max(200).default(""), monthlyUsd: cents, yearlyUsd: cents, active: z.stringbool().default(false), limits: z.string(), features: z.string() }).parse(raw);
  let limits;
  try { limits = limitsSchema.strict().parse(JSON.parse(v.limits)); } catch { throw new AppError("Limits must be valid JSON using the known limit names."); }
  await db.plan.update({ where: { code }, data: { ...v, limits, features: v.features.split("\n").map((x) => x.trim()).filter(Boolean) } });
  await audit(admin, "plan.updated", code, { monthlyUsd: v.monthlyUsd, yearlyUsd: v.yearlyUsd, limits });
}

export async function savePlanPrice(admin: Actor, raw: Record<string, unknown>) {
  const v = z.object({ planCode: z.string(), countryCode: z.string().length(2), currency: z.string().length(3).toUpperCase(), monthly: z.coerce.number().int().min(0), yearly: z.coerce.number().int().min(0) }).parse(raw);
  const { planCode, countryCode, ...data } = v;
  await db.planPrice.upsert({ where: { planCode_countryCode: { planCode, countryCode } }, create: v, update: data });
  await audit(admin, "plan.price_set", `${planCode}:${countryCode}`, data);
}

/** Negotiated agency or enterprise terms, set after an offline agreement. */
export async function grantPlan(admin: Actor, raw: Record<string, unknown>) {
  const v = z.object({ orgId: z.string(), planCode: z.string(), days: z.coerce.number().int().min(1).max(1100), overrides: z.string().default("") }).parse(raw);
  const org = await db.organization.findUnique({ where: { id: v.orgId } }), plan = await db.plan.findUnique({ where: { code: v.planCode } });
  if (!org || !plan || plan.audience !== org.type) throw new AppError("Choose a plan that fits this organisation type.");
  let limitsOverride: Prisma.InputJsonValue | undefined;
  if (v.overrides.trim()) try { limitsOverride = limitsSchema.partial().strict().parse(JSON.parse(v.overrides)) as Prisma.InputJsonValue; } catch { throw new AppError("Overrides must be valid JSON using the known limit names."); }
  const data = { planCode: plan.code, status: "ACTIVE" as const, currentPeriodStart: new Date(), currentPeriodEnd: new Date(Date.now() + v.days * 86_400_000), reminderSentAt: null, ...(limitsOverride ? { limitsOverride } : {}) };
  await db.subscription.upsert({ where: { orgId: org.id }, create: { orgId: org.id, ...data }, update: data });
  await audit(admin, "subscription.granted", org.id, { plan: plan.code, days: v.days, limitsOverride });
}

export async function decideManualPayment(admin: Actor, id: string, received: boolean) {
  const p = await db.payment.findFirst({ where: { id, provider: "mobile_money", status: "AWAITING_CONFIRMATION" } });
  if (!p) throw new AppError("This payment was already processed.");
  await settle(p, { status: received ? "succeeded" : "failed", amount: p.amount, currency: p.currency });
  await audit(admin, received ? "payment.confirmed" : "payment.rejected", p.reference, { amount: p.amount, currency: p.currency });
}

export async function saveSettings(admin: Actor, raw: Record<string, unknown>) {
  const value = settingsSchema.parse({ ...raw, reviewUnverifiedJobs: raw.reviewUnverifiedJobs === "on" });
  await db.setting.upsert({ where: { key: "platform" }, create: { key: "platform", value }, update: { value } });
  await audit(admin, "settings.updated", "platform", value);
}
export async function saveDefaultWeights(admin: Actor, raw: unknown) {
  const value = weightsSchema.parse(raw);
  await db.setting.upsert({ where: { key: "matchWeights" }, create: { key: "matchWeights", value }, update: { value } });
  await audit(admin, "settings.updated", "matchWeights", value);
}
export async function saveCountry(admin: Actor, raw: Record<string, unknown>) {
  const v = z.object({ code: z.string().length(2).toUpperCase(), name: z.string().trim().min(2).max(60), currency: z.string().length(3).toUpperCase(), timezone: z.string().refine((t) => { try { new Intl.DateTimeFormat("en", { timeZone: t }); return true; } catch { return false; } }, "Enter a valid time zone, such as Africa/Accra"), active: z.stringbool().default(false), paymentProviders: z.preprocess((x) => (x == null ? [] : [x].flat()), z.array(z.enum(GATEWAYS.map((g) => g.id)))) }).parse(raw);
  const { code, ...data } = v;
  await db.country.upsert({ where: { code }, create: v, update: data });
  await audit(admin, "country.saved", code, data);
}
export async function saveCategory(admin: Actor, name: string, id?: string) {
  if (id) { const c = await db.jobCategory.findUniqueOrThrow({ where: { id } }); await db.jobCategory.update({ where: { id }, data: { active: !c.active } }); }
  else { const n = z.string().trim().min(2, "Enter a category name").max(60).parse(name); await db.jobCategory.upsert({ where: { name: n }, create: { name: n }, update: { active: true } }); }
  await audit(admin, "category.saved", id ?? name);
}
export async function sponsorJob(admin: Actor, id: string, days: number) {
  await db.job.update({ where: { id }, data: { sponsoredUntil: days > 0 ? new Date(Date.now() + days * 86_400_000) : null } });
  await audit(admin, "job.sponsored", id, { days });
}
