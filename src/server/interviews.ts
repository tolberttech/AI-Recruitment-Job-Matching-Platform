import { z } from "zod";
import { formatInZone, toIcs, zonedToUtc, type CalendarEvent } from "@/domain/calendar";
import type { Interview } from "@/generated/prisma/client";
import { advanceTo } from "./applications";
import { requireFeature, type Entitlements } from "./billing";
import { db } from "./db";
import { AppError, notFound } from "./errors";
import { notify, orgRecipients } from "./notify";

type Actor = { id: string; name: string };

/** Video links. Replace with a Google Meet or Zoom client by implementing this interface. */
export interface MeetingProvider { createLink(o: { title: string; start: Date; durationMin: number }): Promise<string> }
export const meetings: MeetingProvider = { createLink: async () => `${(process.env.MEETING_BASE_URL || "https://meet.jit.si").replace(/\/$/, "")}/ata-${crypto.randomUUID()}` };

/**
 * Calendar sync hook. Invitations carry an .ics file today, which every calendar
 * can import. A Google Calendar client implements the same two calls.
 */
export interface CalendarSync { upsert(e: CalendarEvent, userId: string): Promise<void>; remove(uid: string, userId: string): Promise<void> }
export const calendars: CalendarSync[] = [];

const validTz = (tz: string) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } };
export const interviewInput = z.object({
  startsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a date and time"),
  timezone: z.string().refine(validTz, "Choose a time zone"),
  durationMin: z.coerce.number().int().min(10).max(480),
  format: z.enum(["ONLINE", "ONSITE", "PHONE"]),
  location: z.string().trim().max(300).default(""),
  meetingUrl: z.union([z.literal(""), z.url({ protocol: /^https$/, error: "Enter a link starting with https://" })]).default(""),
  instructions: z.string().trim().max(2000).default(""),
  criteria: z.string().default("").transform((v) => [...new Set(v.split("\n").map((x) => x.trim().slice(0, 120)).filter(Boolean))].slice(0, 12)),
});

export const toEvent = (i: Interview, jobTitle: string): CalendarEvent => ({
  uid: i.id, sequence: i.sequence, title: `Interview: ${jobTitle}`, description: [i.instructions, i.meetingUrl && `Join: ${i.meetingUrl}`].filter(Boolean).join("\n"),
  location: i.meetingUrl || i.location, start: i.startsAt, end: new Date(i.startsAt.getTime() + i.durationMin * 60_000), cancelled: i.status === "CANCELLED",
});

export async function scheduleInterview(actor: Actor, orgId: string, ent: Entitlements, applicationId: string, raw: unknown, id?: string) {
  requireFeature(ent, "interviews", "Interview scheduling");
  const v = interviewInput.parse(raw);
  const startsAt = zonedToUtc(v.startsAt, v.timezone);
  if (!(startsAt.getTime() > Date.now())) throw new AppError("Choose a time in the future.");
  const a = await db.application.findFirst({ where: { id: applicationId, withdrawnAt: null, job: { orgId } }, include: { job: true, profile: true } });
  if (!a) throw notFound("Application");
  if (v.format === "ONSITE" && !v.location) throw new AppError("Enter the interview address.");
  const end = new Date(startsAt.getTime() + v.durationMin * 60_000);
  const near = await db.interview.findMany({ where: { id: { not: id }, status: { in: ["SCHEDULED", "CONFIRMED"] }, startsAt: { lt: end, gt: new Date(startsAt.getTime() - 480 * 60_000) }, application: { profileId: a.profileId, job: { orgId } } } });
  if (near.some((n) => n.startsAt.getTime() + n.durationMin * 60_000 > startsAt.getTime())) throw new AppError("This candidate already has an interview with you at that time.");
  const meetingUrl = v.format === "ONLINE" ? v.meetingUrl || (await meetings.createLink({ title: a.job.title, start: startsAt, durationMin: v.durationMin })) : "";
  const data = { ...v, startsAt, meetingUrl, status: "SCHEDULED" as const, reminderSentAt: null };
  let i: Interview;
  if (id) {
    const old = await db.interview.findFirst({ where: { id, applicationId, status: { in: ["SCHEDULED", "CONFIRMED", "DECLINED"] } } });
    if (!old) throw notFound("Interview");
    i = await db.interview.update({ where: { id }, data: { ...data, sequence: { increment: 1 } } });
  } else i = await db.interview.create({ data: { ...data, applicationId, createdById: actor.id } });
  await advanceTo(actor, orgId, applicationId, "INTERVIEW_SCHEDULED");
  const event = toEvent(i, a.job.title);
  await notify(a.profile.userId, { type: "interview", title: `${id ? "Interview changed" : "Interview invitation"}: ${a.job.title}`, body: `${formatInZone(startsAt, v.timezone)}${v.location ? `\n${v.location}` : ""}${meetingUrl ? `\n${meetingUrl}` : ""}${v.instructions ? `\n\n${v.instructions}` : ""}`, link: `/candidate/applications/${applicationId}`, sms: true, attachments: [{ filename: "interview.ics", content: toIcs(event), contentType: "text/calendar" }] });
  await Promise.all(calendars.map((c) => c.upsert(event, actor.id).catch((e) => console.error("[calendar]", e))));
  return i;
}

export async function setInterviewStatus(actor: Actor, orgId: string, id: string, status: "COMPLETED" | "CANCELLED") {
  const i = await db.interview.findFirst({ where: { id, application: { job: { orgId } } }, include: { application: { include: { job: true, profile: true } } } });
  if (!i) throw notFound("Interview");
  if (["COMPLETED", "CANCELLED"].includes(i.status)) return;
  const u = await db.interview.update({ where: { id }, data: { status, sequence: { increment: 1 } } });
  if (status === "COMPLETED") return advanceTo(actor, orgId, i.applicationId, "INTERVIEW_COMPLETED");
  await notify(i.application.profile.userId, { type: "interview", title: `Interview cancelled: ${i.application.job.title}`, body: `The interview on ${formatInZone(i.startsAt, i.timezone)} will not take place.`, link: `/candidate/applications/${i.applicationId}`, sms: true, attachments: [{ filename: "cancelled.ics", content: toIcs(toEvent(u, i.application.job.title)), contentType: "text/calendar" }] });
  await Promise.all(calendars.map((c) => c.remove(id, actor.id).catch((e) => console.error("[calendar]", e))));
}

export async function respondInterview(profileId: string, id: string, accept: boolean, note: string) {
  const i = await db.interview.findFirst({ where: { id, application: { profileId }, status: { in: ["SCHEDULED", "CONFIRMED", "DECLINED"] }, startsAt: { gt: new Date() } }, include: { application: { include: { job: true } } } });
  if (!i) throw notFound("Interview");
  await db.interview.update({ where: { id }, data: { status: accept ? "CONFIRMED" : "DECLINED", candidateNote: note.slice(0, 500) } });
  await notify(await orgRecipients(i.application.job.orgId), { type: "interview", title: `Interview ${accept ? "confirmed" : "declined"}: ${i.application.job.title}`, body: note, link: `/employer/interviews/${id}` });
}

export const scorecardInput = z.object({
  ratings: z.record(z.string(), z.coerce.number().int().min(1, "Rate every criterion").max(5)),
  recommendation: z.enum(["Advance", "Hold", "Do not advance"], "Choose your recommendation"),
  evidence: z.string().trim().min(20, "Describe the evidence behind your ratings in at least 20 characters").max(5000),
});
export async function saveScorecard(actor: Actor, orgId: string, id: string, raw: unknown) {
  const v = scorecardInput.parse(raw);
  const i = await db.interview.findFirst({ where: { id, status: { not: "CANCELLED" }, application: { job: { orgId } } } });
  if (!i) throw notFound("Interview");
  const ratings = Object.fromEntries(i.criteria.map((c) => [c, v.ratings[c]]));
  if (Object.values(ratings).some((r) => !r)) throw new AppError("Rate every criterion.");
  const data = { ratings, recommendation: v.recommendation, evidence: v.evidence };
  await db.scorecard.upsert({ where: { interviewId_reviewerId: { interviewId: id, reviewerId: actor.id } }, create: { interviewId: id, reviewerId: actor.id, ...data }, update: data });
}
