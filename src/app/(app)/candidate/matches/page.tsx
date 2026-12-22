import Link from "next/link";
import { Empty, Factors, JobCard, PageHeader, Panel } from "@/components/kit";
import { skillDemand } from "@/server/assistants";
import { entitlements } from "@/server/billing";
import { db } from "@/server/db";
import { requireCandidate } from "@/server/guard";
import { jobCard } from "@/server/jobs";
import { jobsForCandidate } from "@/server/matching";

export const metadata = { title: "Matched jobs" };
export default async function Page() {
  const { user, profile } = await requireCandidate();
  const [matches, ent] = await Promise.all([jobsForCandidate(profile.id, 30), entitlements({ userId: user.id })]);
  const premium = ent.limits.advancedMatching, demand = premium ? await skillDemand(profile.id) : [];
  const cards = new Map((await db.job.findMany({ where: { id: { in: matches.map((m) => m.job.id) } }, include: jobCard })).map((c) => [c.id, c]));
  return (
    <>
      <PageHeader title="Matched jobs" description="Ranked by fixed rules that compare your profile with each job's requirements. Your name, age, gender and photo are never used." />
      {demand.length > 0 && <Panel title="Skills to learn next" description="Required skills that are missing from your profile, counted across your closest matches." className="mb-6"><ul className="flex flex-wrap gap-2 text-sm">{demand.map((d) => <li key={d.skill} className="rounded-md bg-secondary px-3 py-1.5">{d.skill} <span className="text-muted-foreground">in {d.jobs} job{d.jobs > 1 ? "s" : ""}</span></li>)}</ul></Panel>}
      {!premium && matches.length > 0 && <p className="mb-4 text-sm text-muted-foreground">Premium adds the full breakdown for each job and the skills to learn next. <Link href="/candidate/billing" className="link">See Premium</Link></p>}
      {matches.length ? <div className="grid gap-3">{matches.map((m) => { const c = cards.get(m.job.id); return c && <JobCard key={c.id} job={c} match={m.match} footer={premium && <details className="relative z-10 mt-3"><summary className="text-sm font-medium">Score breakdown</summary><div className="mt-3"><Factors match={m.match} /></div></details>} />; })}</div> : <Empty title="No matches yet" href="/candidate/profile" cta="Complete your profile">Add skills and work history, then check back as new jobs are posted.</Empty>}
    </>
  );
}
