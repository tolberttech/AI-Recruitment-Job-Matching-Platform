"use server";
import { action, str } from "@/server/action";
import { apply, sendMessage, withdraw } from "@/server/applications";
import { askAssistant, coverLetter } from "@/server/assistants";
import { analyseCv, deleteDocument, fullProfile, reindexProfile, saveProfile, uploadDocument, profileInput } from "@/server/candidates";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { readUpload } from "@/server/extract";
import { requireCandidate } from "@/server/guard";
import { respondInterview } from "@/server/interviews";
import { rateLimit } from "@/server/ratelimit";
import { z } from "zod";
import { EMPLOYMENT_TYPES, WORK_MODES } from "@/domain/labels";

export const uploadDoc = action(async (d, fd) => {
  const { user, profile } = await requireCandidate();
  await rateLimit(`upload:${user.id}`, 20, 3600);
  const kind = d.kind === "CERTIFICATE" ? "CERTIFICATE" : "CV";
  const f = await readUpload(fd.get("file"), kind === "CV" ? ["pdf", "docx"] : ["pdf", "docx", "png", "jpg"]);
  const doc = await uploadDocument({ userId: user.id, profileId: profile.id, kind, ...f });
  return kind === "CV" ? { message: "CV read. Check the details before saving them.", redirect: `/candidate/cv/${doc.id}` } : "Certificate uploaded.";
});
export const removeDoc = action(async (d) => { const { profile } = await requireCandidate(); await deleteDocument(profile.id, str(d.id)); return "Document deleted."; });
export const reanalyse = action(async (d) => { const { user } = await requireCandidate(); await rateLimit(`ai:${user.id}`, 60, 3600); await analyseCv(user.id, str(d.id)); return "Analysis updated."; });

export const saveProfileAction = action(async (d) => {
  const { profile } = await requireCandidate();
  let body: unknown;
  try { body = JSON.parse(str(d.profile)); } catch { throw new AppError("The form could not be read. Reload the page and try again."); }
  await saveProfile(profile.id, profileInput.parse(body), str(d.documentId) || undefined);
  return { message: "Profile saved.", redirect: d.documentId ? "/candidate/profile#visibility" : undefined };
});

const arr = (v: unknown) => (v == null ? [] : [v].flat().map(String));
export const savePreferences = action(async (d) => {
  const { profile } = await requireCandidate();
  const v = z.object({
    preferredIndustries: z.array(z.string().max(80)).max(20), preferredCountries: z.array(z.string().length(2)).max(20), employmentTypes: z.array(z.enum(Object.keys(EMPLOYMENT_TYPES) as (keyof typeof EMPLOYMENT_TYPES)[])), workModes: z.array(z.enum(Object.keys(WORK_MODES) as (keyof typeof WORK_MODES)[])),
    salaryMin: z.preprocess((x) => (x === "" || x == null ? null : x), z.coerce.number("Enter a number").int("Use a whole number").min(0).nullable()), salaryCurrency: z.string().length(3),
  }).parse({ ...d, preferredIndustries: arr(d.preferredIndustries), preferredCountries: arr(d.preferredCountries), employmentTypes: arr(d.employmentTypes), workModes: arr(d.workModes) });
  await db.candidateProfile.update({ where: { id: profile.id }, data: v });
  return "Preferences saved.";
});
export const saveVisibility = action(async (d) => {
  const { profile } = await requireCandidate();
  const published = d.published === "on", p = await fullProfile(profile.id);
  if (published && (!p.headline || !p.skills.length)) throw new AppError("Add a headline and at least one skill before publishing.");
  const consent = d.aiConsent === "on";
  await db.candidateProfile.update({ where: { id: profile.id }, data: { published, visibility: d.searchable === "on" ? "SEARCHABLE" : "PRIVATE", showEmail: d.showEmail === "on", showPhone: d.showPhone === "on", showSalary: d.showSalary === "on", aiConsentAt: consent ? (profile.aiConsentAt ?? new Date()) : null } });
  await reindexProfile(profile.id);
  return published ? "Saved. Your profile is published." : "Saved. Your profile is a draft.";
});

export const toggleSaved = action(async (d) => {
  const { profile } = await requireCandidate();
  const key = { profileId: profile.id, jobId: str(d.jobId) };
  if ((await db.savedJob.deleteMany({ where: key })).count) return "Removed from saved jobs.";
  if (!(await db.job.count({ where: { id: key.jobId } }))) throw new AppError("This job no longer exists.");
  await db.savedJob.create({ data: key });
  return "Job saved.";
});
export const saveSearch = action(async (d) => {
  const { profile } = await requireCandidate();
  if ((await db.savedSearch.count({ where: { profileId: profile.id } })) >= 15) throw new AppError("You can keep up to 15 saved searches.");
  const name = z.string().trim().min(2, "Name this search").max(60).parse(d.name);
  const q = new URLSearchParams(str(d.query).slice(0, 1000));
  q.delete("page");
  await db.savedSearch.create({ data: { profileId: profile.id, name, query: q.toString(), frequency: d.frequency === "WEEKLY" ? "WEEKLY" : "DAILY" } });
  return "Saved. We will tell you about new jobs.";
});
export const updateSearch = action(async (d) => {
  const { profile } = await requireCandidate();
  const where = { id: str(d.id), profileId: profile.id };
  if (d.remove) { await db.savedSearch.deleteMany({ where }); return "Search deleted."; }
  await db.savedSearch.updateMany({ where, data: { frequency: z.enum(["OFF", "DAILY", "WEEKLY"]).parse(d.frequency) } });
  return "Alert updated.";
});

export const applyAction = action(async (d) => {
  const { user, profile } = await requireCandidate();
  const a = await apply(user, profile.id, { jobId: str(d.jobId), documentId: str(d.documentId) || null, coverLetter: str(d.coverLetter), aiAssisted: d.aiAssisted === "1", reviewed: d.reviewed === "on", source: str(d.source) });
  return { message: "Application sent.", redirect: `/candidate/applications/${a.id}` };
});
export const draftLetter = action(async (d) => { const { user, profile } = await requireCandidate(); return { data: await coverLetter(user.id, profile.id, str(d.jobId)) }; });
export const withdrawAction = action(async (d) => { const { user, profile } = await requireCandidate(); await withdraw(user, profile.id, str(d.id)); return "Application withdrawn. The employer can no longer open your CV."; });
const body = z.string().trim().min(1, "Write a message").max(4000);
export const candidateMessage = action(async (d) => { const { user, profile } = await requireCandidate(); await sendMessage(user, str(d.id), body.parse(d.body), { profileId: profile.id }); return "Message sent."; });
export const respond = action(async (d) => { const { profile } = await requireCandidate(); await respondInterview(profile.id, str(d.id), d.answer === "accept", str(d.note)); return d.answer === "accept" ? "Interview confirmed." : "The employer has been told."; });
export const ask = action(async (d) => { const { user, profile } = await requireCandidate(); await askAssistant(user.id, profile.id, str(d.question)); });
export const clearChat = action(async () => { const { user } = await requireCandidate(); await db.assistantMessage.deleteMany({ where: { userId: user.id } }); return "Conversation deleted."; });
