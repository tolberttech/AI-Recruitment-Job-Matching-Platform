import { PDFDocument, StandardFonts } from "pdf-lib";
import { db } from "@/server/db";
import { entitlements } from "@/server/billing";
import { onboard } from "@/server/orgs";
import { saveJob, submitJob } from "@/server/jobs";
import { mergeCv, saveProfile, toInput, fullProfile } from "@/server/candidates";
import { parseCvLocally } from "@/domain/cv";
import { SAMPLE_CV } from "../fixtures";
import type { Limits } from "@/domain/billing";

export async function reset() {
  const t = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${t.map((x) => `"${x.tablename}"`).join(",")} CASCADE`);
  await db.country.createMany({ data: [{ code: "LR", name: "Liberia", currency: "LRD", timezone: "Africa/Monrovia", paymentProviders: ["stripe", "mobile_money"] }, { code: "NG", name: "Nigeria", currency: "NGN", timezone: "Africa/Lagos", paymentProviders: ["paystack"] }] });
  const all: Partial<Limits> = { activeJobs: 2, seats: 2, departments: 1, clients: 1, aiCredits: 5, candidateSearch: true, interviews: true, aiScreening: true, customStages: true, apiAccess: true };
  await db.plan.createMany({
    data: [
      { code: "seeker-free", audience: "CANDIDATE", name: "Free", monthlyUsd: 0, yearlyUsd: 0, limits: {} },
      { code: "seeker-premium", audience: "CANDIDATE", name: "Premium", monthlyUsd: 500, yearlyUsd: 5000, limits: { advancedMatching: true, aiCredits: 2 } },
      { code: "employer-starter", audience: "EMPLOYER", name: "Starter", monthlyUsd: 2900, yearlyUsd: 29000, limits: { activeJobs: 1, seats: 1 } },
      { code: "employer-pro", audience: "EMPLOYER", name: "Professional", monthlyUsd: 7900, yearlyUsd: 79000, limits: all },
      { code: "agency", audience: "AGENCY", name: "Agency", monthlyUsd: 0, yearlyUsd: 0, customPriced: true, limits: all },
    ],
  });
}

let n = 0;
export async function user(name: string) {
  return db.user.create({ data: { id: `u${++n}_${Date.now()}`, name, email: `${name.toLowerCase().replace(/\W/g, "")}${n}@example.com` } });
}
export async function candidate(name = "Mariama Sample", o: { searchable?: boolean; fill?: boolean } = {}) {
  const u = await user(name);
  await onboard({ ...u, role: null }, { kind: "CANDIDATE", countryCode: "LR" });
  const p = await db.candidateProfile.findUniqueOrThrow({ where: { userId: u.id } });
  if (o.fill !== false) await saveProfile(p.id, mergeCv(toInput(await fullProfile(p.id)), parseCvLocally(SAMPLE_CV)));
  await db.candidateProfile.update({ where: { id: p.id }, data: { published: true, visibility: o.searchable ? "SEARCHABLE" : "PRIVATE" } });
  return { user: await db.user.findUniqueOrThrow({ where: { id: u.id } }), profileId: p.id };
}
export async function employer(name = "Hope Org", o: { verified?: boolean; kind?: "EMPLOYER" | "AGENCY" } = {}) {
  const u = await user(`${name} Owner`);
  await onboard({ ...u, role: null }, { kind: o.kind ?? "EMPLOYER", countryCode: "LR", orgName: name });
  const m = await db.orgMember.findFirstOrThrow({ where: { userId: u.id } });
  const org = await db.organization.update({ where: { id: m.orgId }, data: { verification: o.verified === false ? "UNVERIFIED" : "VERIFIED" } });
  return { user: u, org, ent: await entitlements({ orgId: org.id }) };
}
export const JOB = {
  title: "Senior Finance Officer", description: "Lead finance for our donor-funded programmes and make sure every project has accurate, timely accounts that managers can use.",
  responsibilities: "Prepare monthly donor reporting packs\nManage payroll for field staff\nReconcile bank accounts and supervise vouchers\nSupport the annual external audit",
  requiredSkills: "QuickBooks, Financial Reporting", preferredSkills: "Payroll", countryCode: "LR", city: "Monrovia", workMode: "ONSITE", employmentType: "FULL_TIME", level: "MID", minYears: "3", educationLevel: "BACHELOR", languages: "English", industry: "NGO and Development",
};
export async function liveJob(e: Awaited<ReturnType<typeof employer>>, over: Partial<typeof JOB> = {}) {
  const j = await saveJob(e, { ...JOB, ...over });
  return submitJob(e, j.id);
}
export async function pdf(text: string) {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  let page = d.addPage(), y = 800;
  for (const l of text.split("\n")) {
    if (y < 40) { page = d.addPage(); y = 800; }
    page.drawText(l.replace(/•/g, "-"), { x: 40, y, size: 10, font: f });
    y -= 14;
  }
  return Buffer.from(await d.save());
}
export const settled = async <T>(ps: Promise<T>[]) => { const r = await Promise.allSettled(ps); return { ok: r.filter((x) => x.status === "fulfilled").length, failed: r.filter((x) => x.status === "rejected").map((x) => (x as PromiseRejectedResult).reason.message as string) }; };
