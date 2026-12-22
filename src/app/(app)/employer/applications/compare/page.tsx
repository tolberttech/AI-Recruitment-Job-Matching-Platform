import Link from "next/link";
import { Empty, MatchBadge, PageHeader } from "@/components/kit";
import { EDUCATION } from "@/domain/labels";
import type { MatchResult } from "@/domain/matching";
import { fullProfile } from "@/server/candidates";
import { db } from "@/server/db";
import { requireOrg } from "@/server/guard";

export const metadata = { title: "Compare applications" };
export default async function Page({ searchParams }: PageProps<"/employer/applications/compare">) {
  const c = await requireOrg(), { ids } = await searchParams;
  const list = typeof ids === "string" ? ids.split(",").slice(0, 4) : [];
  const apps = await db.application.findMany({ where: { id: { in: list }, withdrawnAt: null, job: { orgId: c.org.id } }, include: { stage: true, job: { select: { title: true } }, profile: { select: { user: { select: { name: true } } } }, interviews: { include: { scorecards: { select: { ratings: true } } } } } });
  const data = await Promise.all(apps.map(async (a) => ({ a, p: await fullProfile(a.profileId), m: a.match as unknown as MatchResult | null })));
  if (data.length < 2) return <><PageHeader back={["/employer/applications", "Applications"]} title="Compare applications" /><Empty title="Select two to four applications to compare" href="/employer/applications" cta="Go to applications" /></>;
  const same = new Set(apps.map((a) => a.jobId)).size === 1;
  const row = (l: string, f: (d: (typeof data)[number]) => React.ReactNode) => <tr className="border-t"><th scope="row" className="p-3 text-left align-top font-medium whitespace-nowrap">{l}</th>{data.map((d) => <td key={d.a.id} className="min-w-48 p-3 align-top">{f(d) || <span className="text-muted-foreground">Not stated</span>}</td>)}</tr>;
  const list2 = (x?: string[]) => (x?.length ? x.join(", ") : null);
  return (
    <><PageHeader back={["/employer/applications", "Applications"]} title="Compare applications" description={same ? apps[0].job.title : "These people applied for different jobs, so their scores are not comparable."} />
      <div className="overflow-x-auto rounded-lg border bg-card"><table className="w-full text-sm"><thead><tr><td />{data.map(({ a }) => <th key={a.id} scope="col" className="p-3 text-left"><Link href={`/employer/applications/${a.id}`} className="link">{a.profile.user.name}</Link></th>)}</tr></thead><tbody>
        {row("Stage", ({ a }) => a.stage.name)}{!same && row("Job", ({ a }) => a.job.title)}{row("Match", ({ a }) => a.matchScore !== null && <MatchBadge score={a.matchScore} />)}
        {row("Skills shown", ({ m }) => list2(m?.matchedSkills))}{row("Skills not shown", ({ m }) => (m && !m.missingSkills.length ? "None" : list2(m?.missingSkills)))}{row("Relevant experience", ({ m }) => m && `${m.relevantYears} of ${m.totalYears} years`)}
        {row("Recent role", ({ p }) => p.experiences[0] && `${p.experiences[0].title}, ${p.experiences[0].company}`)}{row("Education", ({ p }) => list2(p.educations.map((e) => e.degree || EDUCATION[e.level])))}{row("Certifications", ({ p }) => list2(p.certifications.map((x) => x.name)))}{row("Languages", ({ p }) => list2(p.languages.map((x) => x.name)))}
        {row("Interview ratings", ({ a }) => { const r = a.interviews.flatMap((i) => i.scorecards).flatMap((s) => Object.values(s.ratings as Record<string, number>)); return r.length ? `${(r.reduce((x, y) => x + y, 0) / r.length).toFixed(1)} of 5, from ${r.length} ratings` : "No scorecards yet"; })}
      </tbody></table></div></>
  );
}
