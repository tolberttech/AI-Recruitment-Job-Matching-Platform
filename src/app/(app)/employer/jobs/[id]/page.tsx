import Link from "next/link";
import { jobStatus, saveWeights } from "@/app/actions/employer";
import { ActionButton, ActionForm, Submit } from "@/components/form";
import { countryName, date, Empty, Lines, MatchBadge, Notice, PageHeader, Panel, Stat, Stats, Status, Tag } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { EMPLOYMENT_TYPES, JOB_STATUS, LEVELS, WORK_MODES } from "@/domain/labels";
import { FACTORS, type FactorKey } from "@/domain/matching";
import { candidateForOrg } from "@/server/candidates";
import { db } from "@/server/db";
import { hasRole, or404, requireOrg } from "@/server/guard";
import { languageAdvice, orgJob } from "@/server/jobs";
import { candidatesForJob, weightsFor } from "@/server/matching";
import { getDefaultWeights } from "@/server/settings";

export default async function Page({ params }: PageProps<"/employer/jobs/[id]">) {
  const c = await requireOrg(), { id } = await params, j = await or404(orgJob(c.org.id, id)), edit = hasRole(c, "RECRUITER"), L = c.ent.limits;
  const [apps, views, defaults, applied, found] = await Promise.all([
    db.application.groupBy({ by: ["stageId"], where: { jobId: id, withdrawnAt: null }, _count: true }), db.jobView.count({ where: { jobId: id } }), getDefaultWeights(),
    db.application.findMany({ where: { jobId: id }, select: { profileId: true } }), L.candidateSearch ? candidatesForJob(j, 20) : [],
  ]);
  const suggested = found.filter((x) => !applied.some((a) => a.profileId === x.profile.id) && x.match.score >= 40).slice(0, 8);
  const cards = await Promise.all(suggested.map((x) => candidateForOrg(c.org.id, x.profile.id)));
  const w = weightsFor(j, defaults), advice = languageAdvice(j), total = apps.reduce((n, a) => n + a._count, 0);
  const active = ["PUBLISHED", "PENDING_REVIEW"].includes(j.status);
  return (
    <>
      <PageHeader back={["/employer/jobs", "Jobs"]} title={j.title} description={[j.client?.name, j.city, countryName(j.countryCode), WORK_MODES[j.workMode], EMPLOYMENT_TYPES[j.employmentType], LEVELS[j.level]].filter(Boolean).join(" · ")}>
        <Status value={j.status} map={JOB_STATUS} />{j.status === "PUBLISHED" && <Button asChild variant="outline" size="sm"><Link href={`/jobs/${j.slug}`}>Public page</Link></Button>}
        {edit && <><Button asChild variant="outline" size="sm"><Link href={`/employer/jobs/${id}/edit`}>Edit</Link></Button>{active ? <ActionButton action={jobStatus} values={{ id, do: "close" }} confirm="Close this job? It will stop accepting applications.">Close job</ActionButton> : <ActionButton action={jobStatus} values={{ id, do: "publish" }} variant="default">{j.status === "DRAFT" ? "Publish" : "Publish again"}</ActionButton>}</>}
      </PageHeader>
      <div className="grid gap-6">
        {j.status === "PENDING_REVIEW" && <Notice>A moderator is checking this job. You will be notified when it goes live.</Notice>}
        {j.moderationNote && <Notice tone="bad">Moderator&apos;s note: {j.moderationNote}</Notice>}
        <Stats><Stat label="Applications" value={total} href={`/employer/applications?job=${id}`} /><Stat label="Viewed by" value={views} note="Signed-in job seekers" /><Stat label="Published" value={date(j.publishedAt) || "Not yet"} /><Stat label="Closes" value={date(j.expiresAt) || "Not set"} /></Stats>
        {advice.length > 0 && edit && <Panel title="Wording suggestions" description="Optional changes that may bring in a wider range of applicants."><ul className="grid gap-2 text-sm">{advice.map((a) => <li key={a.match}><Tag tone="warn">{a.match}</Tag> <span className="ml-1">{a.advice}</span></li>)}</ul></Panel>}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Panel className="h-fit" title="Suggested candidates" description="People who chose to be found by employers, ranked by the same rules shown on every score.">
            {!L.candidateSearch ? <p className="text-sm text-muted-foreground">Candidate recommendations are part of the Professional plan. <Link href="/employer/billing" className="link">See plans</Link></p> : suggested.length ? <ul className="divide-y">{suggested.map((x, i) => <li key={x.profile.id} className="py-3 first:pt-0 last:pb-0"><div className="flex flex-wrap items-start justify-between gap-2"><div><Link href={`/employer/candidates/${x.profile.id}?job=${id}`} className="link">{cards[i].name}</Link><p className="text-sm text-muted-foreground">{cards[i].headline}</p></div><MatchBadge score={x.match.score} /></div><p className="mt-1 text-sm">{x.match.reasons.slice(0, 2).join(". ")}</p></li>)}</ul> : <Empty title="No close matches right now">New candidates join every week. Check again later.</Empty>}
          </Panel>
          <Panel title="Match weights" description={j.weights ? "Custom for this job" : "Platform defaults"} className="h-fit">
            {edit && L.advancedMatching ? <><ActionForm key={JSON.stringify(w)} action={saveWeights} className="grid gap-2"><input type="hidden" name="id" value={id} />{Object.entries(FACTORS).map(([k, l]) => <label key={k} className="flex items-center justify-between gap-3 text-sm">{l}<input name={k} type="number" min={0} max={100} defaultValue={w[k as FactorKey]} className="field h-8 w-20 text-right" /></label>)}<p className="text-xs text-muted-foreground">Relative importance. Zero leaves a factor out. New applications use the new weights.</p><Submit size="sm" className="w-fit">Save weights</Submit></ActionForm>{j.weights !== null && <div className="mt-2"><ActionButton action={saveWeights} values={{ id, reset: "1" }} variant="ghost">Use defaults</ActionButton></div>}</> : <><ul className="text-sm">{Object.entries(FACTORS).map(([k, l]) => <li key={k} className="flex justify-between py-0.5"><span>{l}</span><span className="tabular-nums">{w[k as FactorKey]}</span></li>)}</ul><p className="mt-3 text-xs text-muted-foreground">Custom weights are part of the Professional plan.</p></>}
          </Panel>
        </div>
        <Panel title="Advert"><div className="grid gap-4 text-sm"><p className="whitespace-pre-line">{j.description}</p>{([["Responsibilities", j.responsibilities], ["Required qualifications", j.qualifications], ["Preferred qualifications", j.preferred], ["How to apply", j.instructions]] as const).map(([t, x]) => x && <div key={t}><h3 className="mb-1 font-semibold">{t}</h3><Lines text={x} /></div>)}<div><h3 className="mb-1 font-semibold">Skills</h3><div className="flex flex-wrap gap-1.5">{j.skills.map((s) => <Tag key={s.id} tone={s.required ? "good" : "neutral"}>{s.name}{s.required ? "" : " (preferred)"}</Tag>)}</div></div></div></Panel>
        {j.evaluationNotes && <Panel title="Private evaluation notes"><p className="text-sm whitespace-pre-line">{j.evaluationNotes}</p></Panel>}
      </div>
    </>
  );
}
