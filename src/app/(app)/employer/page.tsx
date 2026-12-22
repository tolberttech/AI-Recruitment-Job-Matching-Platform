import Link from "next/link";
import { ago, Empty, MatchBadge, Notice, PageHeader, Panel, Stat, Stats, Status } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { formatInZone } from "@/domain/calendar";
import { INTERVIEW_STATUS, JOB_STATUS } from "@/domain/labels";
import { orgMetrics } from "@/server/analytics";
import { db } from "@/server/db";
import { hasRole, requireOrg } from "@/server/guard";

export const metadata = { title: "Dashboard" };
export default async function Page() {
  const c = await requireOrg(), orgId = c.org.id;
  const [m, fresh, interviews, jobs] = await Promise.all([
    orgMetrics(orgId, 30),
    db.application.findMany({ where: { withdrawnAt: null, job: { orgId }, stage: { kind: { in: ["APPLIED", "RECEIVED"] } } }, include: { job: { select: { title: true } }, profile: { select: { headline: true, user: { select: { name: true } } } } }, orderBy: { appliedAt: "asc" }, take: 6 }),
    db.interview.findMany({ where: { application: { job: { orgId } }, startsAt: { gt: new Date() }, status: { in: ["SCHEDULED", "CONFIRMED", "DECLINED"] } }, include: { application: { include: { job: { select: { title: true } }, profile: { select: { user: { select: { name: true } } } } } } }, orderBy: { startsAt: "asc" }, take: 5 }),
    db.job.findMany({ where: { orgId, status: { in: ["PUBLISHED", "PENDING_REVIEW", "DRAFT"] } }, include: { _count: { select: { applications: { where: { withdrawnAt: null } } } } }, orderBy: { updatedAt: "desc" }, take: 5 }),
  ]);
  return (
    <>
      <PageHeader title="Dashboard" description="The last 30 days">{hasRole(c, "RECRUITER") && <Button asChild><Link href="/employer/jobs/new">Post a job</Link></Button>}</PageHeader>
      <div className="grid gap-6">
        {c.org.verification !== "VERIFIED" && <Notice>{c.org.verification === "PENDING" ? "We are checking your organisation. Your jobs are reviewed before they go live until this is done." : <>Your organisation is not verified, so a moderator checks each job before it goes live. <Link href="/employer/company" className="underline">Request verification</Link>.</>}</Notice>}
        <Stats><Stat label="Active jobs" value={m.active} href="/employer/jobs" /><Stat label="Applications" value={m.applications} href="/employer/applications" /><Stat label="Reached interview" value={m.interviewed} href="/employer/interviews" /><Stat label="Hired" value={m.hired} href="/employer/analytics" /></Stats>
        <Panel title="Waiting for review" description="Oldest first" action={<Link href="/employer/applications" className="link text-sm">All applications</Link>}>{fresh.length ? <ul className="divide-y">{fresh.map((a) => <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"><div className="min-w-0"><Link href={`/employer/applications/${a.id}`} className="link">{a.profile.user.name}</Link><p className="text-sm text-muted-foreground">{a.job.title} · {ago(a.appliedAt)}</p></div>{a.matchScore !== null && <MatchBadge score={a.matchScore} />}</li>)}</ul> : <p className="text-sm text-muted-foreground">You are up to date.</p>}</Panel>
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Panel title="Next interviews">{interviews.length ? <ul className="grid gap-3">{interviews.map((i) => <li key={i.id} className="flex items-start justify-between gap-3"><div><Link href={`/employer/interviews/${i.id}`} className="link">{i.application.profile.user.name}</Link><p className="text-sm text-muted-foreground">{i.application.job.title} · {formatInZone(i.startsAt, i.timezone)}</p></div><Status value={i.status} map={INTERVIEW_STATUS} /></li>)}</ul> : <p className="text-sm text-muted-foreground">No interviews booked.</p>}</Panel>
          <Panel title="Jobs">{jobs.length ? <ul className="grid gap-3">{jobs.map((j) => <li key={j.id} className="flex items-start justify-between gap-3"><div><Link href={`/employer/jobs/${j.id}`} className="link">{j.title}</Link><p className="text-sm text-muted-foreground">{j._count.applications} application{j._count.applications === 1 ? "" : "s"}</p></div><Status value={j.status} map={JOB_STATUS} /></li>)}</ul> : <Empty title="No jobs yet" href="/employer/jobs/new" cta="Post your first job" />}</Panel>
        </div>
      </div>
    </>
  );
}
