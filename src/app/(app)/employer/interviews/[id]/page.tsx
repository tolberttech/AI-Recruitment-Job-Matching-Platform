import Link from "next/link";
import { notFound } from "next/navigation";
import { interviewStatus, scorecardAction } from "@/app/actions/employer";
import { ScheduleForm } from "@/components/employer-forms";
import { ActionButton, ActionForm, Select, Submit, Textarea } from "@/components/form";
import { Notice, PageHeader, Panel, Status } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { formatInZone, googleCalendarUrl } from "@/domain/calendar";
import { INTERVIEW_FORMATS, INTERVIEW_STATUS } from "@/domain/labels";
import { db } from "@/server/db";
import { hasRole, requireOrg } from "@/server/guard";
import { toEvent } from "@/server/interviews";

export const metadata = { title: "Interview" };
const wall = (d: Date, tz: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: tz, dateStyle: "short", timeStyle: "short" }).format(d).replace(" ", "T");
export default async function Page({ params }: PageProps<"/employer/interviews/[id]">) {
  const c = await requireOrg(), { id } = await params, edit = hasRole(c, "RECRUITER");
  const i = await db.interview.findFirst({ where: { id, application: { job: { orgId: c.org.id } } }, include: { scorecards: { include: { reviewer: { select: { name: true } } }, orderBy: { createdAt: "asc" } }, application: { include: { job: true, profile: { select: { user: { select: { name: true } } } } } } } });
  if (!i) notFound();
  const zones = [...new Set([i.timezone, ...(await db.country.findMany({ where: { active: true } })).map((x) => x.timezone)])].sort();
  const mine = i.scorecards.find((s) => s.reviewerId === c.user.id), rated = (mine?.ratings ?? {}) as Record<string, number>;
  const open = ["SCHEDULED", "CONFIRMED", "DECLINED"].includes(i.status), started = i.startsAt <= new Date() || i.status === "COMPLETED";
  // Reviewers submit their own scorecard before they can read the others, which keeps judgements independent.
  const others = i.scorecards.filter((s) => s.reviewerId !== c.user.id), canRead = !!mine || !edit;
  return (
    <>
      <PageHeader back={["/employer/interviews", "Interviews"]} title={i.application.profile.user.name} description={<Link href={`/employer/applications/${i.applicationId}`} className="link">{i.application.job.title}</Link>}><Status value={i.status} map={INTERVIEW_STATUS} /></PageHeader>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="grid h-fit gap-6">
          <Panel title="Details"><p className="font-medium">{formatInZone(i.startsAt, i.timezone)}</p><p className="text-sm text-muted-foreground">{INTERVIEW_FORMATS[i.format]}, {i.durationMin} minutes{i.location && ` · ${i.location}`}</p>{i.instructions && <p className="mt-3 text-sm whitespace-pre-line">{i.instructions}</p>}{i.candidateNote && <Notice className="mt-3">Candidate&apos;s note: {i.candidateNote}</Notice>}
            <div className="mt-4 flex flex-wrap gap-2">{open && i.meetingUrl && <Button asChild size="sm"><a href={i.meetingUrl} target="_blank" rel="noreferrer">Join online</a></Button>}{open && <><Button asChild size="sm" variant="outline"><a href={`/api/interviews/${id}/ics`}>Download calendar file</a></Button><Button asChild size="sm" variant="outline"><a href={googleCalendarUrl(toEvent(i, i.application.job.title))} target="_blank" rel="noreferrer">Add to Google Calendar</a></Button></>}{edit && open && <><ActionButton action={interviewStatus} values={{ id, status: "COMPLETED" }}>Mark as done</ActionButton><ActionButton action={interviewStatus} values={{ id, status: "CANCELLED" }} variant="ghost" confirm="Cancel this interview? The candidate will be told.">Cancel interview</ActionButton></>}</div></Panel>
          {edit && open && !i.application.withdrawnAt && <Panel title="Change the time"><details open={i.status === "DECLINED"}><summary className="text-sm font-medium">Reschedule</summary><div className="mt-4"><ScheduleForm applicationId={i.applicationId} zones={zones} initial={{ id, startsAt: wall(i.startsAt, i.timezone), timezone: i.timezone, durationMin: String(i.durationMin), format: i.format, location: i.location, meetingUrl: i.meetingUrl, instructions: i.instructions, criteria: i.criteria.join("\n") }} /></div></details></Panel>}
          {i.application.job.evaluationNotes && <Panel title="Evaluation notes for this job"><p className="text-sm whitespace-pre-line">{i.application.job.evaluationNotes}</p></Panel>}
        </div>
        <div className="grid h-fit gap-6">
          {edit && i.status !== "CANCELLED" && <Panel title="Your scorecard" description="Rate what you saw and heard against each criterion. Leave out anything personal.">{started ? <ActionForm action={scorecardAction} className="grid gap-4"><input type="hidden" name="id" value={id} />
            {i.criteria.map((k) => <fieldset key={k}><legend className="mb-1 text-sm font-medium">{k}</legend><div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <label key={n} className="grid h-9 w-11 cursor-pointer place-items-center rounded-md border text-sm has-checked:border-primary has-checked:bg-accent has-checked:font-semibold has-focus-visible:ring-2 has-focus-visible:ring-ring"><input type="radio" name={`rating:${k}`} value={n} required defaultChecked={rated[k] === n} className="sr-only" />{n}</label>)}</div></fieldset>)}
            {i.criteria.length > 0 && <p className="text-xs text-muted-foreground">1 means no evidence. 5 means strong evidence.</p>}
            <Select label="Your recommendation" name="recommendation" options={["Advance", "Hold", "Do not advance"]} blank="Choose" defaultValue={mine?.recommendation ?? ""} required /><Textarea label="Evidence" name="evidence" rows={5} required defaultValue={mine?.evidence} hint="Give the examples behind your ratings." /><Submit className="w-fit">{mine ? "Update scorecard" : "Save scorecard"}</Submit></ActionForm> : <p className="text-sm text-muted-foreground">You can fill this in once the interview has started.</p>}</Panel>}
          <Panel title="Team scorecards">{!others.length ? <p className="text-sm text-muted-foreground">No other scorecards yet.</p> : !canRead ? <p className="text-sm text-muted-foreground">{others.length} submitted. Save yours first to read them, so your view stays independent.</p> : <ul className="grid gap-5 text-sm">{others.map((s) => <li key={s.id}><p className="font-medium">{s.reviewer.name}: {s.recommendation}</p><ul className="text-muted-foreground">{Object.entries(s.ratings as Record<string, number>).map(([k, v]) => <li key={k}>{k}: {v} of 5</li>)}</ul><p className="mt-1 whitespace-pre-line">{s.evidence}</p></li>)}</ul>}</Panel>
        </div>
      </div>
    </>
  );
}
