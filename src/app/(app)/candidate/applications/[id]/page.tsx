import Link from "next/link";
import { notFound } from "next/navigation";
import { candidateMessage, respond, withdrawAction } from "@/app/actions/candidate";
import { ActionButton, ActionForm, Submit } from "@/components/form";
import { date, MatchBadge, Notice, PageHeader, Panel, Status } from "@/components/kit";
import { Messages } from "@/components/messages";
import { Button } from "@/components/ui/button";
import { formatInZone, googleCalendarUrl } from "@/domain/calendar";
import { INTERVIEW_FORMATS, INTERVIEW_STATUS } from "@/domain/labels";
import { db } from "@/server/db";
import { requireCandidate } from "@/server/guard";
import { toEvent } from "@/server/interviews";

export default async function Page({ params }: PageProps<"/candidate/applications/[id]">) {
  const { profile } = await requireCandidate(), { id } = await params;
  // Recruiter notes, scorecards and AI summaries are deliberately not loaded here.
  const a = await db.application.findFirst({ where: { id, profileId: profile.id }, include: { stage: true, document: { select: { id: true, filename: true } }, job: { include: { org: true } }, events: { where: { type: { in: ["applied", "reapplied", "stage", "withdrawn"] } }, orderBy: { createdAt: "asc" }, select: { id: true, toStage: true, createdAt: true } }, messages: { include: { sender: { select: { name: true } } }, orderBy: { createdAt: "asc" } }, interviews: { orderBy: { startsAt: "desc" } } } });
  if (!a) notFound();
  await db.message.updateMany({ where: { applicationId: id, fromEmployer: true, readAt: null }, data: { readAt: new Date() } });
  const open = !a.withdrawnAt && !["HIRED", "REJECTED"].includes(a.stage.kind);
  return (
    <>
      <PageHeader back={["/candidate/applications", "Applications"]} title={a.job.title} description={a.job.org.name}><Status value={a.stage.kind} map={{ [a.stage.kind]: a.stage.name }} /><Button asChild variant="outline" size="sm"><Link href={`/jobs/${a.job.slug}`}>View job</Link></Button></PageHeader>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid h-fit min-w-0 gap-6">
          {a.interviews.map((i) => { const future = i.startsAt > new Date() && ["SCHEDULED", "CONFIRMED", "DECLINED"].includes(i.status); return (
            <Panel key={i.id} title="Interview" action={<Status value={i.status} map={INTERVIEW_STATUS} />}>
              <p className="font-medium">{formatInZone(i.startsAt, i.timezone)}</p><p className="text-sm text-muted-foreground">{INTERVIEW_FORMATS[i.format]}, {i.durationMin} minutes{i.location && ` · ${i.location}`}</p>
              {i.instructions && <p className="mt-3 text-sm whitespace-pre-line">{i.instructions}</p>}
              {future && <><div className="mt-4 flex flex-wrap gap-2">{i.meetingUrl && <Button asChild size="sm"><a href={i.meetingUrl} target="_blank" rel="noreferrer">Join online</a></Button>}<Button asChild size="sm" variant="outline"><a href={`/api/interviews/${i.id}/ics`}>Download calendar file</a></Button><Button asChild size="sm" variant="outline"><a href={googleCalendarUrl(toEvent(i, a.job.title))} target="_blank" rel="noreferrer">Add to Google Calendar</a></Button></div>
                <ActionForm action={respond} className="mt-4 grid gap-2 border-t pt-4"><input type="hidden" name="id" value={i.id} /><label htmlFor={`note-${i.id}`} className="text-sm font-medium">Note to the employer <span className="font-normal text-muted-foreground">(optional)</span></label><input id={`note-${i.id}`} name="note" maxLength={500} className="field h-9" placeholder="Access needs, or a time that suits you better" /><div className="flex gap-2">{i.status !== "CONFIRMED" && <Submit size="sm" name="answer" value="accept">Confirm</Submit>}{i.status !== "DECLINED" && <Submit size="sm" variant="outline" name="answer" value="decline">I cannot attend</Submit>}</div></ActionForm></>}
            </Panel>); })}
          <Panel title="Messages">{a.withdrawnAt && <Notice className="mb-3">You withdrew this application, so messaging is closed.</Notice>}<Messages id={a.id} list={a.messages} mine="candidate" action={candidateMessage} closed={!!a.withdrawnAt} /></Panel>
          {a.coverLetter && <Panel title="Your cover letter"><p className="text-sm whitespace-pre-line">{a.coverLetter}</p></Panel>}
        </div>
        <div className="grid h-fit gap-6">
          <Panel title="Progress"><ol className="grid gap-3 border-l pl-4 text-sm">{a.events.map((e) => <li key={e.id} className="relative before:absolute before:top-1.5 before:-left-[1.3rem] before:size-2 before:rounded-full before:bg-primary"><p className="font-medium">{e.toStage}</p><p className="text-muted-foreground">{date(e.createdAt)}</p></li>)}</ol></Panel>
          <Panel title="What you sent"><p className="text-sm">{a.document ? <a className="link" href={`/api/documents/${a.document.id}`}>{a.document.filename}</a> : "Profile only, no CV file"}</p>{a.matchScore !== null && <div className="mt-3"><MatchBadge score={a.matchScore} /><p className="mt-1 text-xs text-muted-foreground">Rule-based guide at the time you applied. People make the decision.</p></div>}</Panel>
          {open && <ActionButton action={withdrawAction} values={{ id: a.id }} confirm="Withdraw this application? The employer will lose access to your CV.">Withdraw application</ActionButton>}
        </div>
      </div>
    </>
  );
}
