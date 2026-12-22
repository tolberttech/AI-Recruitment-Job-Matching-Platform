import Link from "next/link";
import { shortlist } from "@/app/actions/employer";
import { ActionButton, ActionForm, Select, Submit } from "@/components/form";
import { countryName, date, Empty, Factors, MatchBadge, PageHeader, Panel, ProfileView } from "@/components/kit";
import { ReportForm } from "@/components/report-form";
import { candidateForOrg, fullProfile } from "@/server/candidates";
import { db } from "@/server/db";
import { hasRole, or404, requireOrg } from "@/server/guard";
import { matchOne } from "@/server/matching";

export const metadata = { title: "Candidate" };
export default async function Page({ params, searchParams }: PageProps<"/employer/candidates/[id]">) {
  const c = await requireOrg(), { id } = await params, { job } = await searchParams;
  if (!c.ent.limits.candidateSearch) return <Empty title="Candidate search is part of the Professional plan" href="/employer/billing" cta="See plans" />;
  const p = await or404(candidateForOrg(c.org.id, id));
  const [entry, jobs, apps, target] = await Promise.all([db.talentPoolEntry.findUnique({ where: { orgId_profileId: { orgId: c.org.id, profileId: id } } }), db.job.findMany({ where: { orgId: c.org.id, status: "PUBLISHED" }, select: { id: true, title: true } }), db.application.findMany({ where: { profileId: id, withdrawnAt: null, job: { orgId: c.org.id } }, include: { job: { select: { title: true } } } }), typeof job === "string" ? db.job.findFirst({ where: { id: job, orgId: c.org.id }, include: { skills: true } }) : null]);
  const m = target && (await matchOne(await fullProfile(id), target));
  return (
    <><PageHeader back={["/employer/candidates", "Candidates"]} title={p.name} description={p.headline}>{m && <MatchBadge score={m.score} />}</PageHeader>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Panel title="Profile" description={[p.city, countryName(p.countryCode), p.salary].filter(Boolean).join(" · ")}><ProfileView p={p} /></Panel>
        <div className="grid h-fit gap-6">
          {apps.length > 0 && <Panel title="Applied to you"><ul className="grid gap-1 text-sm">{apps.map((a) => <li key={a.id}><Link href={`/employer/applications/${a.id}`} className="link">{a.job.title}</Link></li>)}</ul></Panel>}
          {hasRole(c, "RECRUITER") && <Panel title="Talent pool">{jobs.length > 0 ? <ActionForm action={shortlist} className="grid gap-3"><input type="hidden" name="profileId" value={id} /><Select label="Job" name="jobId" options={Object.fromEntries(jobs.map((j) => [j.id, j.title]))} defaultValue={target?.id ?? entry?.jobId ?? undefined} /><Submit name="do" value="invite">Invite to apply</Submit><Submit name="do" value="add" variant="outline">{entry ? "Link to this job" : "Add to talent pool"}</Submit></ActionForm> : <div className="grid gap-2"><p className="text-sm text-muted-foreground">Publish a job to invite this candidate.</p>{!entry && <ActionButton action={shortlist} values={{ profileId: id, do: "add" }}>Add to talent pool</ActionButton>}</div>}{entry && <div className="mt-3 text-sm">{entry.invitedAt && <p className="text-muted-foreground">Invited {date(entry.invitedAt)}</p>}<ActionButton action={shortlist} values={{ profileId: id, do: "remove" }} variant="ghost">Remove from talent pool</ActionButton></div>}</Panel>}
          {m && <Panel title={`Match with ${target.title}`}><Factors match={m} /></Panel>}
          <ReportForm target="CANDIDATE" targetId={id} label="Report this candidate" />
        </div>
      </div></>
  );
}
