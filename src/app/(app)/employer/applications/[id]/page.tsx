import Link from "next/link";
import { addNote, employerMessage, move, placementAction, screen } from "@/app/actions/employer";
import { ScheduleForm } from "@/components/employer-forms";
import { ActionButton, ActionForm, Input, Select, Submit, Textarea } from "@/components/form";
import { ago, countryName, date, EngineNote, Factors, MatchBadge, Notice, PageHeader, Panel, ProfileView, Status, Tag } from "@/components/kit";
import { Messages } from "@/components/messages";
import { ReportForm } from "@/components/report-form";
import { formatInZone } from "@/domain/calendar";
import { INTERVIEW_STATUS } from "@/domain/labels";
import type { MatchResult } from "@/domain/matching";
import { orgApplication } from "@/server/applications";
import type { Screening } from "@/server/assistants";
import { candidateForOrg } from "@/server/candidates";
import { db } from "@/server/db";
import { hasRole, or404, requireOrg } from "@/server/guard";

export const metadata = { title: "Application" };
export const maxDuration = 120;
export default async function Page({ params }: PageProps<"/employer/applications/[id]">) {
  const c = await requireOrg(), { id } = await params, a = await or404(orgApplication(c.org.id, id)), edit = hasRole(c, "RECRUITER"), L = c.ent.limits;
  if (a.withdrawnAt) return <><PageHeader back={["/employer/applications", "Applications"]} title={a.profile.user.name} description={a.job.title} /><Notice>The candidate withdrew this application on {date(a.withdrawnAt)}. Their profile and CV are no longer available to you.</Notice></>;
  const [p, stages, countries] = await Promise.all([candidateForOrg(c.org.id, a.profileId), db.pipelineStage.findMany({ where: { orgId: c.org.id, kind: { not: "WITHDRAWN" } }, orderBy: { position: "asc" } }), db.country.findMany({ where: { active: true } })]);
  if (edit) await db.message.updateMany({ where: { applicationId: id, fromEmployer: false, readAt: null }, data: { readAt: new Date() } });
  const m = a.match as unknown as MatchResult | null, s = a.aiSummary as unknown as Screening | null;
  const zones = [...new Set(countries.map((x) => x.timezone))].sort(), zone = countries.find((x) => x.code === c.org.countryCode)?.timezone ?? "UTC";
  const FIND = { Met: "good", "Partly met": "warn", "Not evidenced": "neutral" } as const;
  return (
    <>
      <PageHeader back={["/employer/applications", "Applications"]} title={p.name} description={<>{p.headline && `${p.headline} · `}<Link href={`/employer/jobs/${a.jobId}`} className="link">{a.job.title}</Link></>}><Status value={a.stage.kind} map={{ [a.stage.kind]: a.stage.name }} />{a.matchScore !== null && <MatchBadge score={a.matchScore} />}</PageHeader>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="order-2 grid h-fit min-w-0 gap-6 lg:order-1">
          <Panel title="Screening summary" description="Helps you read the application. It does not score or recommend anyone." action={edit && L.aiScreening && <ActionButton action={screen} values={{ id }}>{s ? "Summarise again" : "Summarise"}</ActionButton>}>
            {s ? <div className="grid gap-4 text-sm"><p>{s.overview}</p><div><h3 className="mb-2 font-semibold">Requirements and evidence</h3><ul className="grid gap-2">{s.evidence.map((e) => <li key={e.requirement}><span className="font-medium">{e.requirement}</span> <Tag tone={FIND[e.finding]}>{e.finding}</Tag>{e.quote && <blockquote className="mt-1 border-l-2 pl-3 text-muted-foreground">{e.quote}</blockquote>}</li>)}</ul></div>{s.missingInformation.length > 0 && <div><h3 className="mb-1 font-semibold">Ask about</h3><ul className="list-disc pl-5">{s.missingInformation.map((x) => <li key={x}>{x}</li>)}</ul></div>}{s.interviewQuestions.length > 0 && <div><h3 className="mb-1 font-semibold">Interview questions</h3><ul className="list-disc pl-5">{s.interviewQuestions.map((x) => <li key={x}>{x}</li>)}</ul></div>}<EngineNote engine={s.engine} note={s.note} /></div> : <p className="text-sm text-muted-foreground">{L.aiScreening ? "No summary yet." : <>Screening assistance is part of the Professional plan. <Link href="/employer/billing" className="link">See plans</Link></>}</p>}
          </Panel>
          <Panel title="Profile" action={<div className="flex flex-wrap gap-3 text-sm">{a.document && <a href={`/api/documents/${a.document.id}`} className="link">Open CV</a>}</div>}>
            <dl className="mb-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-b pb-4 text-sm">{([["Location", [p.city, countryName(p.countryCode)].filter(Boolean).join(", ")], ["Email", p.email ?? "Not shared, use messages"], ["Phone", p.phone ?? "Not shared"], ["Pay expected", p.salary ?? "Not shared"]] as const).map(([k, v]) => v && <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="[overflow-wrap:anywhere]">{v}</dd></div>)}</dl><ProfileView p={p} />
          </Panel>
          {a.coverLetter && <Panel title="Cover letter" action={a.aiAssisted && <Tag>Written with AI help, reviewed by the candidate</Tag>}><p className="text-sm whitespace-pre-line">{a.coverLetter}</p></Panel>}
          <Panel title="Messages"><Messages id={id} list={a.messages} mine="employer" action={employerMessage} closed={!edit} /></Panel>
          {edit && <Panel title="Schedule an interview">{L.interviews ? <details><summary className="text-sm font-medium">Choose a time</summary><div className="mt-4"><ScheduleForm applicationId={id} zones={zones.includes(zone) ? zones : [zone, ...zones]} initial={{ startsAt: "", timezone: zone, durationMin: "45", format: "ONLINE", location: "", meetingUrl: "", instructions: "", criteria: "" }} /></div></details> : <p className="text-sm text-muted-foreground">Interview scheduling is part of the Professional plan. <Link href="/employer/billing" className="link">See plans</Link></p>}</Panel>}
          {edit && c.org.type === "AGENCY" && a.stage.kind === "HIRED" && <Panel title="Placement">{a.placement ? <p className="text-sm">Recorded, starting {date(a.placement.startDate)}. <Link href="/employer/placements" className="link">See placements</Link></p> : <ActionForm action={placementAction} className="grid gap-3 sm:grid-cols-2"><input type="hidden" name="applicationId" value={id} /><Input label="Start date" name="startDate" type="date" required /><Input label="Monthly pay" name="salary" type="number" min={0} optional /><Input label="Placement fee" name="feeAmount" type="number" min={0} required defaultValue={0} /><Select label="Currency" name="currency" options={["USD", ...new Set(countries.map((x) => x.currency))]} defaultValue={a.job.salaryCurrency} /><Textarea wrap="sm:col-span-2" label="Notes" name="notes" rows={2} optional /><Submit className="w-fit">Record placement</Submit></ActionForm>}</Panel>}
        </div>
        <div className="order-1 grid h-fit gap-6 lg:order-2">
          {edit && <Panel title="Stage"><ActionForm key={a.stageId} action={move} className="grid gap-2"><input type="hidden" name="id" value={id} /><select name="stageId" aria-label="Stage" defaultValue={a.stageId} className="field h-9 py-0">{stages.map((x) => <option key={x.id} value={x.id}>{x.name}{x.notifyCandidate ? "" : " (candidate not told)"}</option>)}</select><input name="note" aria-label="Private reason" placeholder="Private reason (optional)" maxLength={500} className="field h-9" /><Submit>Update stage</Submit></ActionForm></Panel>}
          {m && <Panel title="Why this score" description={m.confidence < 0.6 ? "Based on limited information, so treat it with care." : undefined}>{m.reasons.length > 0 && <ul className="mb-4 list-disc space-y-1 pl-5 text-sm">{m.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}{m.missingRequirements.length > 0 && <div className="mb-4 text-sm"><p className="font-medium">Not shown in the profile</p><p className="text-muted-foreground">{m.missingRequirements.join(", ")}</p></div>}<details><summary className="text-sm font-medium">All factors</summary><div className="mt-3"><Factors match={m} /></div></details><p className="mt-3 text-xs text-muted-foreground">Fixed rules, not AI judgement. Name, age, gender, photo and school prestige are never used.</p></Panel>}
          {a.interviews.length > 0 && <Panel title="Interviews"><ul className="grid gap-3 text-sm">{a.interviews.map((i) => <li key={i.id}><Link href={`/employer/interviews/${i.id}`} className="link">{formatInZone(i.startsAt, i.timezone)}</Link><p className="mt-1 flex items-center gap-2"><Status value={i.status} map={INTERVIEW_STATUS} /><span className="text-muted-foreground">{i.scorecards.length} scorecard{i.scorecards.length === 1 ? "" : "s"}</span></p></li>)}</ul></Panel>}
          <Panel title="Notes" description="Only your team sees these.">{edit && <ActionForm action={addNote} reset className="mb-4 grid gap-2"><input type="hidden" name="id" value={id} /><textarea name="body" aria-label="New note" rows={2} required maxLength={4000} className="field" /><Submit size="sm" variant="outline" className="w-fit">Add note</Submit></ActionForm>}<ul className="grid gap-3 text-sm">{a.notes.map((n) => <li key={n.id}><p className="text-xs text-muted-foreground">{n.author.name} · {ago(n.createdAt)}</p><p className="whitespace-pre-line [overflow-wrap:anywhere]">{n.body}</p></li>)}</ul>{!a.notes.length && <p className="text-sm text-muted-foreground">No notes yet.</p>}</Panel>
          <Panel title="History"><ol className="grid gap-2 text-sm">{a.events.map((e) => <li key={e.id}><p>{e.type === "stage" ? <>{e.fromStage} to <strong className="font-medium">{e.toStage}</strong></> : e.type === "applied" ? "Applied" : e.type === "reapplied" ? "Applied again" : e.type}</p><p className="text-xs text-muted-foreground">{e.actorName} · {date(e.createdAt)}</p>{e.detail && <p className="text-xs">{e.detail}</p>}</li>)}</ol></Panel>
          <ReportForm target="CANDIDATE" targetId={a.profileId} label="Report this candidate" />
        </div>
      </div>
    </>
  );
}
