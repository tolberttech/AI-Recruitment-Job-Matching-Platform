import { z } from "zod";
import { STAGE_KINDS, type StageKind } from "@/domain/labels";
import { asData, runAi } from "./ai/run";
import { db } from "./db";

const FUNNEL: StageKind[] = ["APPLIED", "UNDER_REVIEW", "SHORTLISTED", "INTERVIEW_SCHEDULED", "OFFER_SENT", "HIRED"];
const ORDER = Object.keys(STAGE_KINDS) as StageKind[];

/** Everything here is counted from stored events. Nothing is estimated. */
export async function orgMetrics(orgId: string, days = 90) {
  const since = new Date(Date.now() - days * 86_400_000);
    const [jobs, active, apps, views, shortlistedPool, activity] = await Promise.all([
    db.job.count({ where: { orgId } }), db.job.count({ where: { orgId, status: "PUBLISHED", expiresAt: { gt: new Date() } } }),
    db.application.findMany({ where: { job: { orgId }, appliedAt: { gte: since } }, select: { id: true, appliedAt: true, hiredAt: true, source: true, matchScore: true, stage: { select: { kind: true } }, events: { select: { toKind: true, createdAt: true } }, interviews: { select: { status: true } } } }),
    db.jobView.findMany({ where: { job: { orgId }, viewedAt: { gte: since } }, select: { profileId: true, jobId: true, applyStartedAt: true } }),
    db.talentPoolEntry.count({ where: { orgId } }),
    db.applicationEvent.groupBy({ by: ["actorName"], where: { type: "stage", createdAt: { gte: since }, application: { job: { orgId } } }, _count: true }),
  ]);
  const reached = (a: (typeof apps)[number], k: StageKind) => {
    const kinds = [a.stage.kind, ...a.events.map((e) => e.toKind)].filter((x): x is StageKind => !!x && x !== "REJECTED" && x !== "WITHDRAWN");
    return kinds.some((x) => ORDER.indexOf(x) >= ORDER.indexOf(k));
  };
  const funnel = FUNNEL.map((k) => ({ stage: k === "INTERVIEW_SCHEDULED" ? "Interview" : STAGE_KINDS[k], count: apps.filter((a) => reached(a, k)).length }));
  const hired = apps.filter((a) => a.hiredAt), interviewed = funnel[3].count;
  const hireDays = hired.map((a) => (a.hiredAt!.getTime() - a.appliedAt.getTime()) / 86_400_000).sort((a, b) => a - b);
  const started = views.filter((v) => v.applyStartedAt).length;
  const weeks = new Map<string, number>();
  for (let i = Math.min(12, Math.ceil(days / 7)) - 1; i >= 0; i--) weeks.set(weekOf(new Date(Date.now() - i * 7 * 86_400_000)), 0);
  for (const a of apps) { const w = weekOf(a.appliedAt); if (weeks.has(w)) weeks.set(w, weeks.get(w)! + 1); }
  const count = <T,>(xs: T[], f: (x: T) => string) => [...xs.reduce((m, x) => m.set(f(x), (m.get(f(x)) ?? 0) + 1), new Map<string, number>())].map(([name, n]) => ({ name, count: n })).sort((a, b) => b.count - a.count);
  return {
    days, jobs, active, applications: apps.length, strongMatches: apps.filter((a) => (a.matchScore ?? 0) >= 60).length, shortlisted: funnel[2].count, pool: shortlistedPool, interviewed, hired: hired.length,
    interviewConversion: interviewed ? hired.length / interviewed : null, medianDaysToHire: hireDays.length ? Math.round(hireDays[Math.floor(hireDays.length / 2)]) : null,
    completionRate: started >= 5 ? Math.min(1, apps.length / started) : null, views: views.length,
    waiting: apps.filter((a) => ["APPLIED", "RECEIVED"].includes(a.stage.kind) && a.appliedAt < new Date(Date.now() - 7 * 86_400_000)).length,
    funnel, weekly: [...weeks].map(([week, n]) => ({ week, count: n })), sources: count(apps, (a) => a.source), stages: count(apps, (a) => STAGE_KINDS[a.stage.kind]),
    activity: activity.map((a) => ({ name: a.actorName || "Unknown", count: a._count })).sort((a, b) => b.count - a.count),
  };
}
export type OrgMetrics = Awaited<ReturnType<typeof orgMetrics>>;
function weekOf(d: Date) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x.toISOString().slice(0, 10);
}

/** Suggestions, always shown apart from measured figures and labelled as such. */
export function insights(userId: string, orgId: string, m: OrgMetrics) {
  return runAi({
    feature: "insights", userId, billTo: { orgId }, schema: z.object({ insights: z.array(z.string()) }),
    task: "Suggest up to four practical improvements to this employer's recruitment process, each tied to a figure supplied. State when the numbers are too small to support a conclusion. Do not invent benchmarks.",
    prompt: asData("metrics", m), local: () => ({ insights: localInsights(m) }),
  });
}
export function localInsights(m: OrgMetrics): string[] {
  const out: string[] = [];
  if (m.applications < 10) out.push(`Only ${m.applications} application${m.applications === 1 ? "" : "s"} in this period, so percentages may swing widely.`);
  if (m.waiting) out.push(`${m.waiting} application${m.waiting > 1 ? "s have" : " has"} waited over a week without review. Faster replies usually reduce withdrawals.`);
  if (m.completionRate !== null && m.completionRate < 0.5) out.push("More than half of the people who open your application form do not finish. Shorten the instructions or make the cover letter optional.");
  if (m.applications >= 10 && m.strongMatches / m.applications < 0.25) out.push("Fewer than a quarter of applicants match at 60% or more. Check whether the required skills are clear and truly required.");
  if (m.interviewed >= 5 && m.hired === 0) out.push("Interviews have not yet led to a hire. Review whether scorecard criteria match the job requirements.");
  if (m.active === 0) out.push("You have no active vacancies.");
  return out.length ? out : ["Nothing in these figures needs attention."];
}

export async function platformMetrics() {
  const month = new Date(Date.now() - 30 * 86_400_000);
  const [users, newUsers, orgs, verified, live, pendingJobs, apps, hires, reports, tickets, orgPending, subs, revenue, ai, awaiting] = await Promise.all([
    db.user.groupBy({ by: ["role"], _count: true }), db.user.count({ where: { createdAt: { gt: month } } }), db.organization.count(), db.organization.count({ where: { verification: "VERIFIED" } }),
    db.job.count({ where: { status: "PUBLISHED", expiresAt: { gt: new Date() } } }), db.job.count({ where: { status: "PENDING_REVIEW" } }), db.application.count(), db.application.count({ where: { hiredAt: { not: null } } }),
    db.report.count({ where: { status: "OPEN" } }), db.supportTicket.count({ where: { status: "OPEN" } }), db.organization.count({ where: { verification: "PENDING" } }),
    db.subscription.groupBy({ by: ["planCode", "status"], where: { currentPeriodEnd: { gt: new Date() }, status: { not: "EXPIRED" } }, _count: true }),
    db.payment.groupBy({ by: ["currency"], where: { status: "SUCCEEDED", paidAt: { gt: month } }, _sum: { amount: true }, _count: true }),
    db.aiUsage.aggregate({ where: { createdAt: { gt: month } }, _sum: { costMicroUsd: true, inputTokens: true, outputTokens: true }, _count: true }), db.payment.count({ where: { status: "AWAITING_CONFIRMATION" } }),
  ]);
  return { users, newUsers, orgs, verified, live, pendingJobs, apps, hires, reports, tickets, orgPending, subs, revenue, ai, awaiting };
}
