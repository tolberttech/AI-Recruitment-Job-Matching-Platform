import { z } from "zod";
import { cvSchema, groundCv, parseCvLocally, reviewCv, type ParsedCv } from "@/domain/cv";
import { EDUCATION_ORDER } from "@/domain/matching";
import { normaliseSkill } from "@/domain/skills";
import { db } from "./db";
import { AppError, notFound } from "./errors";
import { extractText, MAX_FILE, type FileType } from "./extract";
import { runAi, asData } from "./ai/run";
import { embed, embedProfile } from "./ai/embeddings";
import { profileParts, type FullProfile } from "./matching";
import { newKey, storage } from "./storage";

export async function fullProfile(id: string): Promise<FullProfile> {
  return db.candidateProfile.findUniqueOrThrow({ where: { id }, include: profileParts });
}

/** Job-related text only. Name and contact details are never indexed or sent to AI. */
export function profileText(p: FullProfile) {
  return [
    p.headline, p.summary, p.skills.map((s) => s.name).join(", "),
    ...p.experiences.map((e) => `${e.title} ${e.company} ${e.industry} ${e.description}`),
    ...p.educations.map((e) => `${e.degree} ${e.field} ${e.institution}`),
    ...p.certifications.map((c) => c.name), ...p.projects.map((x) => `${x.name} ${x.description}`), ...p.languages.map((l) => l.name),
  ].filter(Boolean).join("\n").slice(0, 20_000);
}

export async function reindexProfile(id: string) {
  const p = await fullProfile(id);
  await embedProfile(id, profileText(p), !!p.aiConsentAt);
}

export function completeness(p: FullProfile): { percent: number; missing: string[] } {
  const checks: [string, boolean][] = [
    ["Add a headline", !!p.headline], ["Write a short summary", p.summary.length > 40], ["Set your location", !!p.countryCode && !!p.city], ["Add at least five skills", p.skills.length >= 5],
    ["Add your work history", p.experiences.length > 0], ["Add your education", p.educations.length > 0], ["Add languages", p.languages.length > 0], ["Set job preferences", p.employmentTypes.length > 0 && p.workModes.length > 0],
  ];
  return { percent: Math.round((checks.filter(([, ok]) => ok).length / checks.length) * 100), missing: checks.filter(([, ok]) => !ok).map(([m]) => m) };
}

const EXTRACT_TASK = `Extract the CV in <data name="cv"> into the schema.
Copy names, titles, employers, degrees and certificates exactly as written. Use an empty string, null or empty list for anything the CV does not state. Do not guess dates.
Write "summary" as two or three sentences using only facts in the CV. Use "\\n" between description bullet points and keep their wording. List only skills the CV names.`;

const reviewSchema = z.object({ issues: z.array(z.string()), suggestions: z.array(z.string()) });

export async function uploadDocument(o: { userId: string; profileId: string; kind: "CV" | "CERTIFICATE"; data: Buffer; type: FileType; filename: string }) {
  if (o.data.length > MAX_FILE) throw new AppError("The file is larger than 5 MB.");
  if ((await db.document.count({ where: { profileId: o.profileId } })) >= 20) throw new AppError("You can keep up to 20 documents. Delete one first.");
  let extracted: { text: string; ocr: boolean } | null = null;
  if (o.kind === "CV") {
    extracted = await extractText(o.data, o.type.ext as "pdf" | "docx");
    if (extracted.text.length < 40) throw new AppError("We could not find readable text in this file. Upload a clearer copy.");
  }
  const storageKey = newKey(`documents/${o.profileId}`, o.type.ext);
  await storage().put(storageKey, o.data, o.type.mime);
  const doc = await db.document.create({
    data: { profileId: o.profileId, kind: o.kind, filename: o.filename, mime: o.type.mime, size: o.data.length, storageKey, extractedText: extracted?.text, usedOcr: extracted?.ocr ?? false },
  }).catch(async (e) => { await storage().remove(storageKey); throw e; });
  if (o.kind === "CV") await analyseCv(o.userId, doc.id);
  return doc;
}

export async function analyseCv(userId: string, documentId: string) {
  const doc = await db.document.findFirst({ where: { id: documentId, kind: "CV", profile: { userId } }, include: { profile: true } });
  if (!doc?.extractedText) throw notFound("CV");
  const text = doc.extractedText, consent = !!doc.profile.aiConsentAt;
  const parsed = await runAi<ParsedCv>({ feature: "cv_parse", userId, billTo: { userId }, schema: cvSchema, task: EXTRACT_TASK, prompt: asData("cv", text), allowExternal: consent, local: () => parseCvLocally(text) });
  const { cv, removed } = groundCv(parsed.data, text);
  const rules = reviewCv(cv, text);
  let suggestions = rules.suggestions;
  if (parsed.engine !== "local") {
    const extra = await runAi({
      feature: "cv_improve", userId, billTo: { userId }, schema: reviewSchema, allowExternal: consent, local: () => rules,
      task: "Review the CV for clarity, structure and wording. List unclear or missing information in issues, and up to eight specific, actionable improvements in suggestions. When you suggest a rewrite, use only facts in the CV and put [add number] where a figure is needed.",
      prompt: asData("cv", text),
    });
    rules.issues = [...new Set([...rules.issues, ...extra.data.issues])].slice(0, 12);
    suggestions = [...new Set([...extra.data.suggestions, ...rules.suggestions])].slice(0, 12);
  }
  if (removed.length) rules.issues.push(`${removed.length} item${removed.length > 1 ? "s" : ""} could not be confirmed in your document and ${removed.length > 1 ? "were" : "was"} left out.`);
  const data = { engine: parsed.engine, extracted: cv, issues: rules.issues, suggestions, appliedAt: null };
  return db.cvAnalysis.upsert({ where: { documentId }, create: { documentId, ...data }, update: data });
}

const year = z.number().int().min(1940).max(2100).nullable();
const date = z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/).or(z.literal(""));
const s = (max: number) => z.string().trim().max(max);

/** The whole editable profile, saved as one unit from the editor or the CV review screen. */
export const profileInput = z.object({
  headline: s(120), summary: s(2000), city: s(80), countryCode: z.string().length(2).nullable(),
  skills: z.array(s(60).min(1)).max(80),
  experiences: z.array(z.object({ title: s(120).min(1, "Every role needs a job title"), company: s(120), industry: s(60).default(""), location: s(120).default(""), start: date, end: date, current: z.boolean(), description: s(4000) })).max(30),
  education: z.array(z.object({ institution: s(160), degree: s(160), field: s(120).default(""), level: z.enum(EDUCATION_ORDER), startYear: year, endYear: year })).max(15),
  certifications: z.array(z.object({ name: s(160).min(1, "Every certification needs a name"), issuer: s(120), year })).max(30),
  languages: z.array(z.object({ name: s(40).min(1), level: s(30) })).max(15),
  projects: z.array(z.object({ name: s(120).min(1, "Every project needs a name"), url: z.union([z.literal(""), z.url({ protocol: /^https?$/, error: "Enter a full link starting with https://" })]), description: s(1000) })).max(20).default([]),
});
export type ProfileInput = z.infer<typeof profileInput>;

const toDate = (m: string) => (m ? new Date(`${m.slice(0, 7)}-01T00:00:00Z`) : null);

export async function saveProfile(profileId: string, raw: unknown, fromDocument?: string) {
  const p = profileInput.parse(raw);
  for (const e of p.experiences) if (e.start && e.end && !e.current && e.end < e.start) throw new AppError(`${e.title}: the end date is before the start date.`);
  const skills = [...new Map(p.skills.map(normaliseSkill).filter((x) => x.key).map((x) => [x.key, x])).values()];
  await db.$transaction(async (tx) => {
    const where = { where: { profileId } };
    await Promise.all([tx.experience.deleteMany(where), tx.education.deleteMany(where), tx.candidateSkill.deleteMany(where), tx.certification.deleteMany(where), tx.language.deleteMany(where), tx.project.deleteMany(where)]);
    await tx.candidateProfile.update({
      where: { id: profileId },
      data: {
        headline: p.headline, summary: p.summary, city: p.city, countryCode: p.countryCode,
        skills: { create: skills }, certifications: { create: p.certifications }, projects: { create: p.projects },
        languages: { create: p.languages }, educations: { create: p.education },
        experiences: { create: p.experiences.map(({ start, end, ...e }) => ({ ...e, startDate: toDate(start), endDate: e.current ? null : toDate(end) })) },
      },
    });
    if (fromDocument) await tx.cvAnalysis.updateMany({ where: { documentId: fromDocument, document: { profileId } }, data: { appliedAt: new Date() } });
  });
  await reindexProfile(profileId);
}

export function toInput(p: FullProfile): ProfileInput {
  const m = (d: Date | null) => d?.toISOString().slice(0, 7) ?? "";
  return {
    headline: p.headline, summary: p.summary, city: p.city, countryCode: p.countryCode, skills: p.skills.map((x) => x.name),
    experiences: p.experiences.map((e) => ({ title: e.title, company: e.company, industry: e.industry, location: e.location, start: m(e.startDate), end: m(e.endDate), current: e.current, description: e.description })),
    education: p.educations.map((e) => ({ institution: e.institution, degree: e.degree, field: e.field, level: e.level, startYear: e.startYear, endYear: e.endYear })),
    certifications: p.certifications.map((c) => ({ name: c.name, issuer: c.issuer, year: c.year })),
    languages: p.languages.map((l) => ({ name: l.name, level: l.level })), projects: p.projects.map((x) => ({ name: x.name, url: x.url, description: x.description })),
  };
}

/** Parsed CV laid over the current profile: the CV fills in, existing preferences and projects stay. */
export function mergeCv(current: ProfileInput, cv: ParsedCv): ProfileInput {
  return {
    ...current, headline: cv.headline || current.headline, summary: cv.summary || current.summary, city: current.city || cv.city,
    skills: [...new Map([...current.skills, ...cv.skills].map((x) => [normaliseSkill(x).key, x])).values()],
    experiences: cv.experiences.length ? cv.experiences.map((e) => ({ ...e, industry: "" })) : current.experiences,
    education: cv.education.length ? cv.education : current.education,
    certifications: cv.certifications.length ? cv.certifications : current.certifications,
    languages: cv.languages.length ? cv.languages : current.languages,
  };
}

export async function deleteDocument(profileId: string, id: string) {
  const d = await db.document.findFirst({ where: { id, profileId }, include: { applications: { where: { withdrawnAt: null }, select: { id: true } } } });
  if (!d) throw notFound("Document");
  if (d.applications.length) throw new AppError("This CV is attached to an active application. Withdraw the application first.");
  await db.document.delete({ where: { id } });
  await storage().remove(d.storageKey);
}

/** Who may open a file: its owner, or a member of an organisation holding a live application that includes it. */
export async function authorisedDocument(user: { id: string }, id: string) {
  return db.document.findFirst({
    where: { id, OR: [{ profile: { userId: user.id } }, { applications: { some: { withdrawnAt: null, job: { org: { status: "ACTIVE", members: { some: { userId: user.id } } } } } } }] },
  });
}

export interface CandidateCard {
  id: string; name: string; headline: string; summary: string; city: string; countryCode: string | null; email: string | null; phone: string | null; salary: string | null; applied: boolean;
  skills: string[]; experiences: FullProfile["experiences"]; educations: FullProfile["educations"]; certifications: FullProfile["certifications"]; languages: FullProfile["languages"]; projects: FullProfile["projects"];
}

/**
 * The single place that decides what an employer sees. Before an application,
 * only discoverable profiles, with a shortened name and no contact details.
 */
export async function candidateForOrg(orgId: string, profileId: string): Promise<CandidateCard> {
  const p = await db.candidateProfile.findUnique({
    where: { id: profileId },
    include: { ...profileParts, user: { select: { name: true, email: true, phone: true, status: true } }, applications: { where: { withdrawnAt: null, job: { orgId } }, select: { id: true } } },
  });
  const applied = !!p?.applications.length;
  if (!p || p.user.status !== "ACTIVE" || !(applied || (p.published && p.visibility === "SEARCHABLE"))) throw notFound("Candidate");
  return {
    id: p.id, name: applied ? p.user.name : shortName(p.user.name), headline: p.headline, summary: p.summary, city: p.city, countryCode: p.countryCode, applied,
    email: applied && p.showEmail ? p.user.email : null, phone: applied && p.showPhone ? p.user.phone : null,
    salary: p.showSalary && p.salaryMin ? `${p.salaryCurrency} ${p.salaryMin.toLocaleString("en")} per month` : null,
    skills: p.skills.map((x) => x.name), experiences: p.experiences, educations: p.educations, certifications: p.certifications, languages: p.languages, projects: p.projects,
  };
}
export function shortName(name: string) {
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? `${first} ${rest.at(-1)![0].toUpperCase()}.` : first;
}

/** Removes the account, its files and everything that hangs off them. Payment records keep no name. */
export async function deleteAccount(userId: string) {
  const u = await db.user.findUniqueOrThrow({ where: { id: userId }, include: { profile: { include: { documents: true } }, memberships: { include: { org: { include: { members: true } } } } } });
  if (u.role === "ADMIN" && (await db.user.count({ where: { role: "ADMIN" } })) === 1) throw new AppError("The only administrator cannot be deleted.");
  const orphaned: string[] = [];
  for (const m of u.memberships) {
    if (m.org.members.length === 1) orphaned.push(m.orgId);
    else if (m.role === "OWNER" && m.org.members.filter((x) => x.role === "OWNER").length === 1) throw new AppError(`Make someone else the owner of ${m.org.name} before deleting your account.`);
  }
  const keys = [...(u.profile?.documents.map((d) => d.storageKey) ?? []), ...u.memberships.filter((m) => orphaned.includes(m.orgId)).flatMap((m) => m.org.logoKey ?? [])];
  await db.$transaction(async (tx) => {
    await tx.placement.updateMany({ where: { application: { profile: { userId } } }, data: { candidateName: "Deleted candidate" } });
    // Stage rows restrict deletion while applications exist, so clear jobs first.
    await tx.job.deleteMany({ where: { orgId: { in: orphaned } } });
    await tx.organization.deleteMany({ where: { id: { in: orphaned } } });
    await tx.payment.updateMany({ where: { userId }, data: { payerLabel: "Deleted account", userId: null } });
    await tx.aiUsage.updateMany({ where: { userId }, data: { userId: null } });
    await tx.applicationEvent.updateMany({ where: { actorId: userId }, data: { actorId: null, actorName: "Deleted account" } });
    await tx.usageCounter.deleteMany({ where: { subject: `user:${userId}` } });
    await tx.user.delete({ where: { id: userId } });
    await tx.auditLog.create({ data: { action: "account.deleted", target: userId } });
  });
  await Promise.all(keys.map((k) => storage().remove(k).catch((e) => console.error("[storage]", k, e.message))));
}

export async function exportAccount(userId: string) {
  return db.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      name: true, email: true, phone: true, countryCode: true, role: true, createdAt: true, notifications: true, assistant: true, reports: true, tickets: { include: { messages: true } },
      profile: { include: { ...profileParts, documents: { select: { filename: true, kind: true, size: true, createdAt: true, analysis: true } }, savedJobs: true, savedSearches: true, applications: { select: { appliedAt: true, coverLetter: true, withdrawnAt: true, match: true, job: { select: { title: true, org: { select: { name: true } } } }, stage: { select: { name: true } }, messages: true, interviews: { select: { startsAt: true, format: true, status: true } } } } } },
      memberships: { select: { role: true, org: { select: { name: true } } } },
    },
  });
}

export interface CandidateQuery { q?: string; country?: string; skills?: string[]; level?: string; page?: number }
const PER_PAGE = 20;
/** Employer search over candidates who chose to be found. Only job-related text is searched, so results cannot reveal hidden contact details. */
export async function searchCandidates(orgId: string, s: CandidateQuery) {
  const page = Math.max(1, s.page ?? 1), keys = (s.skills ?? []).map((k) => normaliseSkill(k).key).filter(Boolean);
  const level = (EDUCATION_ORDER as readonly string[]).indexOf(s.level ?? "");
  let ranked: string[] | null = null;
  if (s.q?.trim()) {
    const e = await embed(s.q), like = `%${s.q.trim().replace(/[\\%_]/g, "\\$&")}%`, floor = e.model.startsWith("local") ? 0.12 : 0.25;
    ranked = (await db.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM (SELECT c."id", (ts_rank(to_tsvector('english', c."searchText"), websearch_to_tsquery('english', ${s.q})) * 2 + CASE WHEN c."headline" ILIKE ${like} THEN 1 ELSE 0 END)::float8
          + CASE WHEN c."embeddingModel" = ${e.model} THEN 1 - (c."embedding" <=> ${e.vector}::vector) ELSE 0 END AS rank,
          (to_tsvector('english', c."searchText") @@ websearch_to_tsquery('english', ${s.q}) OR c."headline" ILIKE ${like} OR (c."embeddingModel" = ${e.model} AND 1 - (c."embedding" <=> ${e.vector}::vector) > ${floor}::float8)) AS hit
        FROM "CandidateProfile" c WHERE c."published" AND c."visibility" = 'SEARCHABLE') t WHERE hit ORDER BY rank DESC LIMIT 500`).map((r) => r.id);
  }
  const rows = await db.candidateProfile.findMany({
    where: { published: true, visibility: "SEARCHABLE", user: { status: "ACTIVE" }, ...(ranked ? { id: { in: ranked } } : {}), ...(s.country ? { countryCode: s.country } : {}), ...(level > 0 ? { educations: { some: { level: { in: EDUCATION_ORDER.slice(level) } } } } : {}), AND: keys.map((key) => ({ skills: { some: { key } } })) },
    select: { id: true }, orderBy: { updatedAt: "desc" },
  });
  const ids = rows.map((r) => r.id);
  if (ranked) ids.sort((a, b) => ranked.indexOf(a) - ranked.indexOf(b));
  const cards = await Promise.all(ids.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((id) => candidateForOrg(orgId, id)));
  return { cards, total: ids.length, pages: Math.ceil(ids.length / PER_PAGE), page };
}
