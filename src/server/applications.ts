import { STAGE_KINDS, type StageKind } from "@/domain/labels";
import type { Prisma } from "@/generated/prisma/client";
import { requireFeature, type Entitlements } from "./billing";
import { fullProfile } from "./candidates";
import { db, type Tx } from "./db";
import { AppError, notFound } from "./errors";
import { liveJob, matchOne } from "./matching";
import { notify, orgRecipients } from "./notify";
import { rateLimit } from "./ratelimit";

type Actor = { id: string; name: string };
const CLOSED: StageKind[] = ["HIRED", "REJECTED", "WITHDRAWN"];

export const createStages = (orgId: string, tx: Tx = db) =>
  tx.pipelineStage.createMany({ data: (Object.keys(STAGE_KINDS) as StageKind[]).map((kind, position) => ({ orgId, kind, name: STAGE_KINDS[kind], position, notifyCandidate: !["APPLIED", "INTERVIEW_COMPLETED", "WITHDRAWN"].includes(kind) })) });

export async function apply(actor: Actor, profileId: string, o: { jobId: string; documentId: string | null; coverLetter: string; aiAssisted: boolean; reviewed: boolean; source: string }) {
  await rateLimit(`apply:${actor.id}`, 30, 86_400);
  const job = await db.job.findFirst({ where: { id: o.jobId, ...liveJob() }, include: { skills: true } });
  if (!job) throw new AppError("This job is no longer accepting applications.");
  if (await db.orgMember.count({ where: { orgId: job.orgId, userId: actor.id } })) throw new AppError("You cannot apply to your own organisation.");
  if (o.aiAssisted && !o.reviewed) throw new AppError("Confirm that you have reviewed the AI-assisted text before sending it.");
  if (o.documentId && !(await db.document.count({ where: { id: o.documentId, profileId, kind: "CV" } }))) throw notFound("CV");
  const p = await fullProfile(profileId);
  if (!p.published) throw new AppError("Publish your profile before applying, so the employer can read it.");
  const match = await matchOne(p, job);
  const stage = await db.pipelineStage.findFirstOrThrow({ where: { orgId: job.orgId, kind: "APPLIED" }, orderBy: { position: "asc" } });
  const prior = await db.application.findUnique({ where: { jobId_profileId: { jobId: job.id, profileId } }, include: { stage: true } });
  if (prior && !prior.withdrawnAt) throw new AppError("You have already applied for this job.");
  const data = { stageId: stage.id, documentId: o.documentId, coverLetter: o.coverLetter.slice(0, 6000), aiAssisted: o.aiAssisted, source: o.source.slice(0, 40) || "direct", matchScore: match.score, match: match as unknown as Prisma.InputJsonValue, appliedAt: new Date(), stageSince: new Date(), withdrawnAt: null };
  const event = { actorId: actor.id, actorName: actor.name, type: prior ? "reapplied" : "applied", toStage: stage.name, toKind: stage.kind };
  const app = await db.application.upsert({
    where: { jobId_profileId: { jobId: job.id, profileId } },
    create: { jobId: job.id, profileId, ...data, events: { create: event } },
    update: { ...data, events: { create: event } },
  });
  await notify(await orgRecipients(job.orgId), { type: "application", title: `New application for ${job.title}`, link: `/employer/applications/${app.id}` });
  await notify(actor.id, { type: "application", title: `Application sent: ${job.title}`, body: "You can follow its progress from your dashboard.", link: `/candidate/applications/${app.id}` });
  return app;
}

export const orgApplicationInclude = {
  stage: true, job: { include: { skills: true } }, document: { select: { id: true, filename: true, extractedText: true } },
  profile: { select: { id: true, headline: true, aiConsentAt: true, userId: true, user: { select: { name: true } } } },
  notes: { include: { author: { select: { name: true } } }, orderBy: { createdAt: "desc" } }, events: { orderBy: { createdAt: "desc" } }, messages: { include: { sender: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
  interviews: { include: { scorecards: { include: { reviewer: { select: { name: true } } } } }, orderBy: { startsAt: "desc" } }, placement: true,
} satisfies Prisma.ApplicationInclude;

export async function orgApplication(orgId: string, id: string) {
  const a = await db.application.findFirst({ where: { id, job: { orgId } }, include: orgApplicationInclude });
  if (!a) throw notFound("Application");
  return a;
}

/** Every stage change is made by a named person and recorded. No code path moves an application because of a score. */
export async function moveStage(actor: Actor, orgId: string, id: string, stageId: string, note = "") {
  const [a, stage] = await Promise.all([
    db.application.findFirst({ where: { id, job: { orgId } }, include: { stage: true, job: true, profile: true } }),
    db.pipelineStage.findFirst({ where: { id: stageId, orgId } }),
  ]);
  if (!a) throw notFound("Application");
  if (!stage) throw notFound("Stage");
  if (a.withdrawnAt) throw new AppError("The candidate has withdrawn this application.");
  if (stage.kind === "WITHDRAWN") throw new AppError("Only the candidate can withdraw an application.");
  if (a.stageId === stage.id) return;
  await db.application.update({
    where: { id },
    data: { stageId: stage.id, stageSince: new Date(), hiredAt: stage.kind === "HIRED" ? new Date() : null, events: { create: { actorId: actor.id, actorName: actor.name, type: "stage", fromStage: a.stage.name, toStage: stage.name, toKind: stage.kind, detail: note.slice(0, 500) } } },
  });
  if (stage.notifyCandidate) {
    // Candidates see a neutral status, never the recruiter's note.
    await notify(a.profile.userId, { type: "status", title: stage.kind === "REJECTED" ? `Update on your application for ${a.job.title}` : `${a.job.title}: ${stage.name}`, body: stage.kind === "REJECTED" ? "The employer has decided not to take this application further. Thank you for applying." : `Your application moved to ${stage.name}.`, link: `/candidate/applications/${id}`, sms: ["SHORTLISTED", "OFFER_SENT", "HIRED"].includes(stage.kind) });
  }
}

/** Workflow automation: follows a recruiter's own action forward, and never moves an application back or closes it. */
export async function advanceTo(actor: Actor, orgId: string, id: string, kind: StageKind) {
  const [a, target] = await Promise.all([db.application.findFirst({ where: { id, job: { orgId } }, include: { stage: true } }), db.pipelineStage.findFirst({ where: { orgId, kind }, orderBy: { position: "asc" } })]);
  if (a && target && !CLOSED.includes(a.stage.kind) && a.stage.position < target.position) await moveStage(actor, orgId, id, target.id);
}

export async function withdraw(actor: Actor, profileId: string, id: string) {
  const a = await db.application.findFirst({ where: { id, profileId }, include: { job: true, stage: true } });
  if (!a) throw notFound("Application");
  if (a.withdrawnAt) return;
  if (a.stage.kind === "HIRED") throw new AppError("This application is complete.");
  const stage = await db.pipelineStage.findFirstOrThrow({ where: { orgId: a.job.orgId, kind: "WITHDRAWN" } });
  await db.$transaction([
    db.application.update({ where: { id }, data: { stageId: stage.id, stageSince: new Date(), withdrawnAt: new Date(), events: { create: { actorId: actor.id, actorName: actor.name, type: "withdrawn", fromStage: a.stage.name, toStage: stage.name, toKind: "WITHDRAWN" } } } }),
    db.interview.updateMany({ where: { applicationId: id, status: { in: ["SCHEDULED", "CONFIRMED"] } }, data: { status: "CANCELLED" } }),
  ]);
  await notify(await orgRecipients(a.job.orgId), { type: "application", title: `An application for ${a.job.title} was withdrawn`, link: `/employer/applications/${id}` });
}

export async function sendMessage(actor: Actor, id: string, body: string, as: { orgId: string } | { profileId: string }) {
  await rateLimit(`msg:${actor.id}`, 60, 3600);
  const employer = "orgId" in as;
  const a = await db.application.findFirst({ where: employer ? { id, job: { orgId: as.orgId } } : { id, profileId: as.profileId }, include: { job: true, profile: true } });
  if (!a) throw notFound("Application");
  if (a.withdrawnAt) throw new AppError("This application was withdrawn, so messaging is closed.");
  await db.message.create({ data: { applicationId: id, senderId: actor.id, fromEmployer: employer, body } });
  await notify(employer ? a.profile.userId : await orgRecipients(a.job.orgId), { type: "message", title: `New message about ${a.job.title}`, link: `${employer ? "/candidate" : "/employer"}/applications/${id}` });
}

/** Pipeline customisation. Stage kinds stay fixed so analytics keep their meaning after a rename. */
export async function updateStages(orgId: string, ent: Entitlements, op: { do: "rename" | "remove" | "up" | "down" | "notify" | "add"; id?: string; name?: string; kind?: StageKind }) {
  requireFeature(ent, "customStages", "Pipeline customisation");
  const stages = await db.pipelineStage.findMany({ where: { orgId }, orderBy: { position: "asc" } });
  if (op.do === "add") {
    if (!op.name?.trim() || !op.kind || !(op.kind in STAGE_KINDS)) throw new AppError("Enter a stage name and type.");
    if (stages.length >= 25) throw new AppError("A pipeline can have up to 25 stages.");
    const after = stages.findLast((s) => s.kind === op.kind)?.position ?? stages.length;
    await db.$transaction([db.pipelineStage.updateMany({ where: { orgId, position: { gt: after } }, data: { position: { increment: 1 } } }), db.pipelineStage.create({ data: { orgId, name: op.name.trim().slice(0, 40), kind: op.kind, position: after + 1 } })]);
    return;
  }
  const i = stages.findIndex((s) => s.id === op.id), s = stages[i];
  if (!s) throw notFound("Stage");
  if (op.do === "rename") {
    if (!op.name?.trim()) throw new AppError("Enter a stage name.");
    await db.pipelineStage.update({ where: { id: s.id }, data: { name: op.name.trim().slice(0, 40) } });
  } else if (op.do === "notify") await db.pipelineStage.update({ where: { id: s.id }, data: { notifyCandidate: !s.notifyCandidate } });
  else if (op.do === "remove") {
    if (["APPLIED", "WITHDRAWN", "HIRED", "REJECTED"].includes(s.kind) && stages.filter((x) => x.kind === s.kind).length === 1) throw new AppError("This stage is required and can only be renamed.");
    if (await db.application.count({ where: { stageId: s.id } })) throw new AppError("Move the applications out of this stage first.");
    await db.pipelineStage.delete({ where: { id: s.id } });
  } else {
    const o = stages[i + (op.do === "up" ? -1 : 1)];
    if (o) await db.$transaction([db.pipelineStage.update({ where: { id: s.id }, data: { position: o.position } }), db.pipelineStage.update({ where: { id: o.id }, data: { position: s.position } })]);
  }
}
