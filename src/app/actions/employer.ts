"use server";
import { z } from "zod";
import type { FeeStatus, MemberRole } from "@/generated/prisma/client";
import { FACTORS } from "@/domain/matching";
import type { StageKind } from "@/domain/labels";
import { action, str, type Data } from "@/server/action";
import { moveStage, orgApplication, sendMessage, updateStages } from "@/server/applications";
import { draftJob, interviewKit, screenApplication } from "@/server/assistants";
import { insights, orgMetrics } from "@/server/analytics";
import { audit } from "@/server/audit";
import { requireFeature } from "@/server/billing";
import { candidateForOrg } from "@/server/candidates";
import { db } from "@/server/db";
import { AppError, notFound } from "@/server/errors";
import { readUpload } from "@/server/extract";
import { requireOrg } from "@/server/guard";
import { saveScorecard, scheduleInterview, setInterviewStatus } from "@/server/interviews";
import { closeJob, languageAdvice, orgJob, saveJob, setJobWeights, submitJob } from "@/server/jobs";
import { notify } from "@/server/notify";
import { addDepartment, changeMember, createApiKey, invite, orgInput, recordPlacement, requestVerification, saveClient, setFeeStatus } from "@/server/orgs";
import { newKey, storage } from "@/server/storage";

export const saveJobAction = action(async (d) => {
  const c = await requireOrg("RECRUITER");
  const job = await saveJob(c, d, str(d.id) || undefined);
  const advice = languageAdvice(job);
  if (d.intent === "publish") {
    const p = await submitJob(c, job.id);
    return { message: p.status === "PUBLISHED" ? "Your job is live." : "Your job was sent for review. We will tell you when it is live.", redirect: `/employer/jobs/${job.id}` };
  }
  return { message: advice.length ? `Saved. ${advice.length} wording suggestion${advice.length > 1 ? "s" : ""} to look at.` : "Job saved.", redirect: `/employer/jobs/${job.id}` };
});
export const jobStatus = action(async (d) => {
  const c = await requireOrg("RECRUITER");
  if (d.do === "close") { await closeJob(c.org.id, str(d.id)); return "Job closed. It no longer accepts applications."; }
  const j = await submitJob(c, str(d.id));
  return j.status === "PUBLISHED" ? "Your job is live." : "Your job was sent for review.";
});
export const draftJobAction = action(async (d) => { const c = await requireOrg("RECRUITER"); return { data: await draftJob(c.user.id, c.org.id, d) }; });
const weights = (d: Data) => Object.fromEntries(Object.keys(FACTORS).map((k) => [k, d[k]]));
export const saveWeights = action(async (d) => {
  const c = await requireOrg("RECRUITER");
  requireFeature(c.ent, "advancedMatching", "Custom match weights");
  await setJobWeights(c.org.id, str(d.id), d.reset ? null : weights(d));
  return d.reset ? "Default weights restored." : "Weights saved.";
});

export const move = action(async (d) => { const c = await requireOrg("RECRUITER"); await moveStage(c.user, c.org.id, str(d.id), str(d.stageId), str(d.note)); return "Stage updated."; });
export const bulkMove = action(async (d) => {
  const c = await requireOrg("RECRUITER");
  const ids = [d.ids ?? []].flat().slice(0, 100);
  if (!ids.length) throw new AppError("Select at least one application.");
  for (const id of ids) await moveStage(c.user, c.org.id, id, str(d.stageId));
  return `${ids.length} application${ids.length > 1 ? "s" : ""} updated.`;
});
export const addNote = action(async (d) => {
  const c = await requireOrg("RECRUITER");
  const a = await orgApplication(c.org.id, str(d.id));
  await db.applicationNote.create({ data: { applicationId: a.id, authorId: c.user.id, body: z.string().trim().min(1, "Write a note").max(4000).parse(d.body) } });
  return "Note added.";
});
export const employerMessage = action(async (d) => { const c = await requireOrg("RECRUITER"); await sendMessage(c.user, str(d.id), z.string().trim().min(1, "Write a message").max(4000).parse(d.body), { orgId: c.org.id }); return "Message sent."; });
export const screen = action(async (d) => { const c = await requireOrg("RECRUITER"); await screenApplication(c.user.id, c.org.id, c.ent, str(d.id)); return "Summary ready."; });

export const shortlist = action(async (d) => {
  const c = await requireOrg("RECRUITER");
  requireFeature(c.ent, "candidateSearch", "The candidate database");
  const profileId = str(d.profileId), orgId = c.org.id;
  await candidateForOrg(orgId, profileId);
  if (d.do === "remove") { await db.talentPoolEntry.deleteMany({ where: { orgId, profileId } }); return "Removed from your talent pool."; }
  const jobId = str(d.jobId) || null;
  if (jobId) await orgJob(orgId, jobId);
  const e = await db.talentPoolEntry.upsert({ where: { orgId_profileId: { orgId, profileId } }, create: { orgId, profileId, jobId }, update: jobId ? { jobId } : {} });
  if (d.do === "invite") {
    if (!jobId) throw new AppError("Choose a job to invite this candidate to.");
    const job = await db.job.findFirstOrThrow({ where: { id: jobId } });
    if (job.status !== "PUBLISHED") throw new AppError("Publish the job before inviting candidates.");
    if (e.invitedAt && e.jobId === jobId && Date.now() - e.invitedAt.getTime() < 14 * 86_400_000) throw new AppError("You invited this candidate recently.");
    await db.talentPoolEntry.update({ where: { id: e.id }, data: { invitedAt: new Date() } });
    const p = await db.candidateProfile.findUniqueOrThrow({ where: { id: profileId } });
    await notify(p.userId, { type: "invite", title: `${c.org.name} invited you to apply: ${job.title}`, body: "Read the job and apply if it suits you. Your contact details have not been shared.", link: `/jobs/${job.slug}?source=invite` });
    return "Invitation sent.";
  }
  return "Added to your talent pool.";
});

export const scheduleAction = action(async (d) => {
  const c = await requireOrg("RECRUITER");
  const i = await scheduleInterview(c.user, c.org.id, c.ent, str(d.applicationId), d, str(d.id) || undefined);
  return { message: "Invitation sent to the candidate.", redirect: `/employer/interviews/${i.id}` };
});
export const kitAction = action(async (d) => { const c = await requireOrg("RECRUITER"); return { data: await interviewKit(c.user.id, c.org.id, str(d.applicationId)) }; });
export const interviewStatus = action(async (d) => { const c = await requireOrg("RECRUITER"); await setInterviewStatus(c.user, c.org.id, str(d.id), d.status === "COMPLETED" ? "COMPLETED" : "CANCELLED"); return "Interview updated."; });
export const scorecardAction = action(async (d) => {
  const c = await requireOrg("RECRUITER");
  const ratings = Object.fromEntries(Object.entries(d).filter(([k]) => k.startsWith("rating:")).map(([k, v]) => [k.slice(7), v]));
  await saveScorecard(c.user, c.org.id, str(d.id), { ratings, recommendation: d.recommendation, evidence: d.evidence });
  return "Scorecard saved.";
});

export const saveCompany = action(async (d, fd) => {
  const c = await requireOrg("ADMIN");
  const v = orgInput.parse(d);
  const logo = fd.get("logo");
  let logoKey: string | undefined;
  if (logo instanceof File && logo.size) {
    const f = await readUpload(logo, ["png", "jpg", "webp"]);
    logoKey = newKey(`logos/${c.org.id}`, f.type.ext);
    await storage().put(logoKey, f.data, f.type.mime);
  }
  // Changing the legal name after verification needs a fresh check.
  const renamed = c.org.verification === "VERIFIED" && v.name !== c.org.name;
  await db.organization.update({ where: { id: c.org.id }, data: { ...v, ...(logoKey ? { logoKey } : {}), ...(renamed ? { verification: "UNVERIFIED" } : {}) } });
  if (logoKey && c.org.logoKey) await storage().remove(c.org.logoKey);
  if (renamed) await audit(c.user, "org.renamed", c.org.id, { from: c.org.name, to: v.name });
  return renamed ? "Saved. Request verification again for the new name." : "Company profile saved.";
});
export const verifyRequest = action(async (d) => { const c = await requireOrg("ADMIN"); await requestVerification(c.user, c.org.id, { registrationNumber: str(d.registrationNumber), note: str(d.note) }); return "Request sent. We usually check the registration and website before replying."; });

export const inviteMember = action(async (d) => {
  const c = await requireOrg("ADMIN");
  const r = await invite(c.user, c.org, c.ent, str(d.email), z.enum(["ADMIN", "RECRUITER", "VIEWER"]).parse(d.role));
  return { message: r.emailed ? "Invitation emailed." : "Invitation created. Copy the link and send it to your colleague.", data: r.emailed ? undefined : r.url };
});
export const memberAction = action(async (d) => { const c = await requireOrg("ADMIN"); await changeMember(c.user, c.org.id, str(d.id), z.enum(["OWNER", "ADMIN", "RECRUITER", "VIEWER", "REMOVE"]).parse(d.role) as MemberRole); return "Team updated."; });
export const revokeInvite = action(async (d) => { const c = await requireOrg("ADMIN"); await db.orgInvite.deleteMany({ where: { id: str(d.id), orgId: c.org.id, acceptedAt: null } }); return "Invitation cancelled."; });
export const departmentAction = action(async (d) => {
  const c = await requireOrg("ADMIN");
  if (d.remove) { if (!(await db.department.deleteMany({ where: { id: str(d.id), orgId: c.org.id } })).count) throw notFound("Department"); return "Department removed."; }
  await addDepartment(c.org.id, c.ent, str(d.name));
  return "Department added.";
});
export const apiKeyAction = action(async (d) => {
  const c = await requireOrg("ADMIN");
  if (d.revoke) { await db.apiKey.updateMany({ where: { id: str(d.revoke), orgId: c.org.id }, data: { revokedAt: new Date() } }); await audit(c.user, "org.api_key_revoked", c.org.id); return "Key revoked."; }
  return { message: "Copy the key now. It is shown only once.", data: await createApiKey(c.user, c.org.id, c.ent, str(d.name)) };
});
export const stageAction = action(async (d) => { const c = await requireOrg("ADMIN"); await updateStages(c.org.id, c.ent, { do: z.enum(["rename", "remove", "up", "down", "notify", "add"]).parse(d.do), id: str(d.id), name: str(d.name), kind: str(d.kind) as StageKind }); return "Pipeline updated."; });

async function agency() { const c = await requireOrg("RECRUITER"); if (c.org.type !== "AGENCY") throw new AppError("This is an agency feature."); return c; }
export const clientAction = action(async (d) => { const c = await agency(); await saveClient(c.org.id, c.ent, d, str(d.id) || undefined); return "Client saved."; });
export const placementAction = action(async (d) => { const c = await agency(); await recordPlacement(c.org.id, str(d.applicationId), d); return "Placement recorded."; });
export const feeAction = action(async (d) => { const c = await agency(); await setFeeStatus(c.org.id, str(d.id), z.enum(["PENDING", "INVOICED", "PAID", "WAIVED"]).parse(d.feeStatus) as FeeStatus); return "Fee status updated."; });
export const insightsAction = action(async (d) => {
  const c = await requireOrg("RECRUITER");
  requireFeature(c.ent, "advancedAnalytics", "Advanced analytics");
  return { data: await insights(c.user.id, c.org.id, await orgMetrics(c.org.id, z.coerce.number().int().min(7).max(365).catch(90).parse(d.days))) };
});
