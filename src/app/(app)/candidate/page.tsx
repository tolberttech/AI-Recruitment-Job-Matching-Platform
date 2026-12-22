import Link from "next/link";
import { countryName, date, Empty, FEE_WARNING, JobCard, Notice, PageHeader, Panel, Stat, Stats, Status } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { formatInZone } from "@/domain/calendar";
import { completeness, fullProfile } from "@/server/candidates";
import { db } from "@/server/db";
import { requireCandidate } from "@/server/guard";
import { jobCard } from "@/server/jobs";
import { jobsForCandidate } from "@/server/matching";

export const metadata = { title: "Dashboard" };
export default async function Page() {
  const { user, profile } = await requireCandidate();
  const [p, apps, saved, interviews, views] = await Promise.all([
    fullProfile(profile.id), db.application.findMany({ where: { profileId: profile.id }, include: { stage: true, job: { include: { org: { select: { name: true } } } } }, orderBy: { stageSince: "desc" } }), db.savedJob.count({ where: { profileId: profile.id } }),
    db.interview.findMany({ where: { application: { profileId: profile.id }, startsAt: { gt: new Date() }, status: { in: ["SCHEDULED", "CONFIRMED"] } }, include: { application: { include: { job: true } } }, orderBy: { startsAt: "asc" } }),
    db.jobView.findMany({ where: { profileId: profile.id }, include: { job: { select: { title: true, slug: true, countryCode: true, city: true } } }, orderBy: { viewedAt: "desc" }, take: 5 }),
  ]);
  const done = completeness(p), matches = p.skills.length ? await jobsForCandidate(profile.id, 3) : [];
  const cards = await db.job.findMany({ where: { id: { in: matches.map((m) => m.job.id) } }, include: jobCard });
  const open = apps.filter((a) => !["HIRED", "REJECTED", "WITHDRAWN"].includes(a.stage.kind));
  return (
    <>
      <PageHeader title={`Hello, ${user.name.split(" ")[0]}`}><Button asChild><Link href="/jobs">Find jobs</Link></Button></PageHeader>
      <div className="grid gap-6">
        {done.percent < 100 || !p.published ? <Panel title={p.published ? `Your profile is ${done.percent}% complete` : "Your profile is a draft"} description={p.published ? "Fuller profiles get more accurate matches." : "Publish it so you can apply for jobs."} action={<Button asChild size="sm" variant="outline"><Link href={p.skills.length ? "/candidate/profile" : "/candidate/cv"}>{p.skills.length ? "Edit profile" : "Upload your CV"}</Link></Button>}><div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={done.percent} aria-label="Profile completeness"><div className="h-full bg-primary" style={{ width: `${done.percent}%` }} /></div>{done.missing.length > 0 && <p className="mt-3 text-sm text-muted-foreground">Next: {done.missing.slice(0, 3).join(" · ")}</p>}</Panel> : null}
        <Stats><Stat label="Open applications" value={open.length} href="/candidate/applications" /><Stat label="Interviews ahead" value={interviews.length} /><Stat label="Saved jobs" value={saved} href="/candidate/saved" /><Stat label="All applications" value={apps.length} href="/candidate/applications" /></Stats>
        {interviews.length > 0 && <Panel title="Upcoming interviews"><ul className="grid gap-3">{interviews.map((i) => <li key={i.id} className="flex flex-wrap items-center justify-between gap-2"><div><Link href={`/candidate/applications/${i.applicationId}`} className="link">{i.application.job.title}</Link><p className="text-sm text-muted-foreground">{formatInZone(i.startsAt, i.timezone)}</p></div><Status value={i.status} map={{ SCHEDULED: "Reply needed", CONFIRMED: "Confirmed" }} /></li>)}</ul></Panel>}
        <section><div className="mb-3 flex items-baseline justify-between"><h2 className="text-lg font-semibold">Best matches</h2>{matches.length > 0 && <Link href="/candidate/matches" className="link text-sm">See all</Link>}</div>
          {matches.length ? <div className="grid gap-3">{matches.map((m) => { const c = cards.find((x) => x.id === m.job.id); return c && <JobCard key={c.id} job={c} match={m.match} />; })}</div> : <Empty title={p.skills.length ? "No open jobs to match yet" : "Add your skills to see matches"} href={p.skills.length ? "/jobs" : "/candidate/cv"} cta={p.skills.length ? "Browse jobs" : "Upload your CV"}>{p.skills.length ? "Save a search and we will tell you when something suitable is posted." : "Your CV is the quickest way to start."}</Empty>}</section>
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Recent applications">{apps.length ? <ul className="grid gap-3">{apps.slice(0, 5).map((a) => <li key={a.id} className="flex items-center justify-between gap-3"><div className="min-w-0"><Link href={`/candidate/applications/${a.id}`} className="link block truncate">{a.job.title}</Link><p className="truncate text-sm text-muted-foreground">{a.job.org.name} · {date(a.appliedAt)}</p></div><Status value={a.stage.kind} map={{ [a.stage.kind]: a.stage.name }} /></li>)}</ul> : <p className="text-sm text-muted-foreground">Applications you send will appear here.</p>}</Panel>
          <Panel title="Recently viewed">{views.length ? <ul className="grid gap-3">{views.map((v) => <li key={v.jobId}><Link href={`/jobs/${v.job.slug}`} className="link">{v.job.title}</Link><p className="text-sm text-muted-foreground">{[v.job.city, countryName(v.job.countryCode)].filter(Boolean).join(", ")}</p></li>)}</ul> : <p className="text-sm text-muted-foreground">Jobs you open will appear here.</p>}</Panel>
        </div>
        <Notice>{FEE_WARNING}</Notice>
      </div>
    </>
  );
}
