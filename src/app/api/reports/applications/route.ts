import { toCsv } from "@/domain/csv";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { hasRole, loadOrg } from "@/server/guard";

export async function GET(req: Request) {
  const c = await loadOrg();
  if (!hasRole(c, "RECRUITER") || !c.ent.limits.advancedAnalytics) return new Response("Report exports need the recruiter role and a plan with advanced analytics.", { status: 403 });
  const q = new URL(req.url).searchParams, jobId = q.get("job") ?? undefined, clientId = q.get("client") ?? undefined;
  const rows = await db.application.findMany({ where: { withdrawnAt: null, job: { orgId: c.org.id, id: jobId, clientId } }, include: { job: { include: { client: true } }, stage: true, profile: { include: { user: { select: { name: true } } } }, interviews: { select: { status: true } } }, orderBy: { appliedAt: "desc" }, take: 10_000 });
  await audit(c.user, "report.exported", c.org.id, { rows: rows.length });
  const d = (x: Date | null) => x?.toISOString().slice(0, 10);
  const csv = toCsv([["Candidate", "Job", "Client", "Stage", "Applied", "In stage since", "Match score (rule-based estimate)", "Interviews", "Hired", "Source"], ...rows.map((a) => [a.profile.user.name, a.job.title, a.job.client?.name, a.stage.name, d(a.appliedAt), d(a.stageSince), a.matchScore, a.interviews.length, d(a.hiredAt), a.source])]);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="applications-${d(new Date())}.csv"`, "Cache-Control": "no-store" } });
}
