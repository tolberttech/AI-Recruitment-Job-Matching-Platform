import { z } from "zod";
import { EDUCATION_ORDER, weightsSchema } from "@/domain/matching";
import { normaliseSkill } from "@/domain/skills";
import { slugify } from "@/domain/text";
import { assessJobRisk, inclusiveLanguageIssues, jobFingerprint } from "@/domain/trust";
import { EMPLOYMENT_TYPES, LEVELS, WORK_MODES } from "@/domain/labels";
import { Prisma } from "@/generated/prisma/client";
import { embed, embedJob, embeddingModel } from "./ai/embeddings";
import { audit } from "./audit";
import { requireWithin, type Entitlements } from "./billing";
import { db } from "./db";
import { AppError, notFound } from "./errors";
import { liveJob } from "./matching";
import { notify, orgRecipients } from "./notify";
import { getSettings } from "./settings";

const keys = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const list = z.string().default("").transform((v) => [...new Set(v.split(/[,\n]/).map((x) => x.trim()).filter(Boolean))].slice(0, 40));
const money = z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number("Enter a number").int("Use a whole number").min(0).max(1_000_000_000).nullable());
const optId = z.string().default("").transform((v) => v || null);

export const jobInput = z.object({
  title: z.string().trim().min(3, "Enter a job title").max(120),
  description: z.string().trim().min(30, "Describe the job in at least 30 characters").max(10_000),
  responsibilities: z.string().trim().max(6000).default(""), qualifications: z.string().trim().max(6000).default(""), preferred: z.string().trim().max(6000).default(""),
  instructions: z.string().trim().max(3000).default(""), evaluationNotes: z.string().trim().max(10_000).default(""),
  category: z.string().max(80).default(""), industry: z.string().max(80).default(""), countryCode: z.string().length(2, "Choose a country"), city: z.string().trim().max(80).default(""),
  workMode: z.enum(keys(WORK_MODES)), employmentType: z.enum(keys(EMPLOYMENT_TYPES)), level: z.enum(keys(LEVELS)),
  minYears: z.coerce.number().int().min(0).max(40).default(0), educationLevel: z.enum(EDUCATION_ORDER).default("NONE"),
  salaryMin: money, salaryMax: money, salaryCurrency: z.string().length(3).default("USD"), showSalary: z.stringbool().default(false), isNgo: z.stringbool().default(false),
  requiredSkills: list, preferredSkills: list, languages: list, certifications: list,
  departmentId: optId, clientId: optId,
  expiresAt: z.string().default("").transform((v) => (v ? new Date(`${v}T23:59:59Z`) : null)),
}).refine((j) => !j.salaryMin || !j.salaryMax || j.salaryMax >= j.salaryMin, { path: ["salaryMax"], message: "The maximum must be at least the minimum" });

type Actor = { id: string; email: string };
type Ctx = { user: Actor; org: { id: string }; ent: Entitlements };

export async function orgJob(orgId: string, id: string) {
  const j = await db.job.findFirst({ where: { id, orgId }, include: { skills: true, client: true, department: true } });
  if (!j) throw notFound("Job");
  return j;
}

export async function saveJob(ctx: Ctx, raw: unknown, id?: string) {
  const { requiredSkills, preferredSkills, ...j } = jobInput.parse(raw);
  const orgId = ctx.org.id;
  const existing = id ? await orgJob(orgId, id) : null;
  if (j.departmentId && !(await db.department.count({ where: { id: j.departmentId, orgId } }))) throw notFound("Department");
  if (j.clientId && !(await db.agencyClient.count({ where: { id: j.clientId, orgId } }))) throw notFound("Client");
  const skills = new Map<string, { name: string; key: string; required: boolean }>();
  for (const [names, required] of [[preferredSkills, false], [requiredSkills, true]] as const) for (const n of names) { const s = normaliseSkill(n); if (s.key) skills.set(s.key, { ...s, required }); }
  const data = { ...j, expiresAt: j.expiresAt ?? existing?.expiresAt ?? null, fingerprint: jobFingerprint(j) };
  const job = existing
    ? await db.job.update({ where: { id: existing.id }, data: { ...data, skills: { deleteMany: {}, create: [...skills.values()] } } })
    : await db.job.create({ data: { ...data, orgId, createdById: ctx.user.id, slug: `${slugify(j.title)}-${crypto.randomUUID().slice(0, 8)}`, skills: { create: [...skills.values()] } } });
  await embedJob(job.id, [j.title, j.category, j.industry, j.city, [...skills.values()].map((s) => s.name).join(", "), j.description, j.responsibilities, j.qualifications, j.preferred].filter(Boolean).join("\n"));
  // A live posting is screened again whenever it changes.
  if (existing?.status === "PUBLISHED") return screen(job.id, ctx.user);
  return job;
}

async function screen(id: string, actor: Actor) {
  const job = await db.job.findUniqueOrThrow({ where: { id }, include: { org: true } });
  const cfg = await getSettings();
  const verified = job.org.verification === "VERIFIED";
  const [duplicates, jobsToday] = await Promise.all([
    db.job.count({ where: { fingerprint: job.fingerprint, id: { not: id }, status: { in: ["PUBLISHED", "PENDING_REVIEW"] } } }),
    db.job.count({ where: { orgId: job.orgId, publishedAt: { gt: new Date(Date.now() - 86_400_000) } } }),
  ]);
  const risk = assessJobRisk(
    { text: [job.title, job.description, job.responsibilities, job.qualifications, job.preferred, job.instructions].join("\n"), salaryMax: job.salaryMax, salaryCurrency: job.salaryCurrency, level: job.level },
    { verified, duplicates, jobsToday, orgAgeDays: (Date.now() - job.org.createdAt.getTime()) / 86_400_000 },
  );
  const wasApproved = job.status === "PUBLISHED";
  const hold = risk.score >= cfg.riskReviewThreshold || (!verified && cfg.reviewUnverifiedJobs && !wasApproved);
  const updated = await db.job.update({
    where: { id },
    data: {
      riskScore: risk.score, riskFlags: risk.flags as unknown as Prisma.InputJsonValue, status: hold ? "PENDING_REVIEW" : "PUBLISHED", moderationNote: "",
      publishedAt: hold ? job.publishedAt : (job.publishedAt ?? new Date()),
      expiresAt: job.expiresAt && job.expiresAt > new Date() ? job.expiresAt : new Date(Date.now() + cfg.jobDurationDays * 86_400_000),
    },
  });
  if (hold && risk.score >= 60) await audit(actor, "job.flagged", id, { score: risk.score, flags: risk.flags.map((f) => f.code) });
  return updated;
}

export async function submitJob(ctx: Ctx, id: string) {
  const job = await orgJob(ctx.org.id, id);
  if (["PUBLISHED", "PENDING_REVIEW"].includes(job.status)) return job;
  if (job.expiresAt && job.expiresAt < new Date()) await db.job.update({ where: { id }, data: { expiresAt: null } });
  // Reserve the slot under a lock so parallel requests cannot exceed the plan.
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "Organization" WHERE "id" = ${ctx.org.id} FOR UPDATE`;
    requireWithin(ctx.ent, "activeJobs", await tx.job.count({ where: { orgId: ctx.org.id, status: { in: ["PUBLISHED", "PENDING_REVIEW"] } } }), "active job postings");
    await tx.job.update({ where: { id }, data: { status: "PENDING_REVIEW" } });
  });
  return screen(id, ctx.user);
}

export async function closeJob(orgId: string, id: string) {
  await orgJob(orgId, id);
  await db.job.update({ where: { id }, data: { status: "CLOSED" } });
}

export async function setJobWeights(orgId: string, id: string, raw: unknown | null) {
  await orgJob(orgId, id);
  await db.job.update({ where: { id }, data: { weights: raw === null ? Prisma.DbNull : weightsSchema.parse(raw) } });
}

export async function moderateJob(admin: Actor, id: string, approve: boolean, note: string) {
  const cfg = await getSettings();
  const job = await db.job.findUnique({ where: { id } });
  if (!job) throw notFound("Job");
  if (approve && job.status !== "PENDING_REVIEW") throw new AppError("Only a job in review can be approved.");
  const future = job.expiresAt && job.expiresAt > new Date();
  await db.job.update({ where: { id }, data: approve ? { status: "PUBLISHED", moderationNote: "", publishedAt: job.publishedAt ?? new Date(), expiresAt: future ? job.expiresAt : new Date(Date.now() + cfg.jobDurationDays * 86_400_000) } : { status: "REJECTED", moderationNote: note } });
  await audit(admin, approve ? "job.approved" : "job.rejected", id, { note });
  await notify(await orgRecipients(job.orgId), { type: "job", title: approve ? `${job.title} is now live` : `${job.title} was not approved`, body: note, link: `/employer/jobs/${id}` });
}

/** Advice for the editor; never blocks saving. */
export const languageAdvice = (j: { title: string; description: string; responsibilities: string; qualifications: string; preferred: string }) => inclusiveLanguageIssues([j.title, j.description, j.responsibilities, j.qualifications, j.preferred].join("\n"));

// ───────────────────────── Search ─────────────────────────

const many = z.preprocess((v) => (v == null || v === "" ? [] : Array.isArray(v) ? v : String(v).split(",")), z.array(z.string().max(80)).max(30));
export const searchSchema = z.object({
  q: z.string().trim().max(200).catch(""), mode: z.enum(["keyword", "semantic"]).catch("keyword"),
  country: many.catch([]), city: z.string().trim().max(80).catch(""), industry: many.catch([]), category: many.catch([]), skills: many.catch([]),
  type: many.catch([]), work: many.catch([]), level: many.catch([]), education: z.enum(["", ...EDUCATION_ORDER]).catch(""),
  salaryMin: z.coerce.number().int().min(0).catch(0), currency: z.string().max(3).catch(""), ngo: z.stringbool().catch(false), sort: z.enum(["relevance", "newest"]).catch("relevance"),
  page: z.coerce.number().int().min(1).max(500).catch(1),
}).partial();
export type JobSearch = z.infer<typeof searchSchema>;

export const jobCard = { skills: { where: { required: true }, take: 6 }, org: { select: { name: true, slug: true, verification: true, logoKey: true, id: true } }, client: { select: { industry: true } } } satisfies Prisma.JobInclude;
export type JobCardData = Prisma.JobGetPayload<{ include: typeof jobCard }>;
export const PAGE_SIZE = 20;

export async function searchJobs(raw: JobSearch, since?: Date) {
  const s = raw, page = s.page ?? 1, q = s.q ?? "";
  const valid = <T extends object>(m: T, v?: string[]) => v?.filter((x): x is Extract<keyof T, string> => x in m) ?? [];
  const type = valid(EMPLOYMENT_TYPES, s.type), work = valid(WORK_MODES, s.work), level = valid(LEVELS, s.level);
  const and: Prisma.JobWhereInput[] = [liveJob()];
  if (since) and.push({ publishedAt: { gt: since } });
  if (s.country?.length) and.push({ countryCode: { in: s.country } });
  if (s.city) and.push({ city: { contains: s.city, mode: "insensitive" } });
  if (s.industry?.length) and.push({ industry: { in: s.industry } });
  if (s.category?.length) and.push({ category: { in: s.category } });
  if (type.length) and.push({ employmentType: { in: type } });
  if (work.length) and.push({ workMode: { in: work } });
  if (level.length) and.push({ level: { in: level } });
  // "Education up to X": jobs the searcher would qualify for
  if (s.education) and.push({ educationLevel: { in: EDUCATION_ORDER.slice(0, EDUCATION_ORDER.indexOf(s.education) + 1) } });
  for (const k of s.skills ?? []) and.push({ skills: { some: { key: normaliseSkill(k).key } } });
  if (s.salaryMin) and.push({ showSalary: true, ...(s.currency ? { salaryCurrency: s.currency } : {}), OR: [{ salaryMax: { gte: s.salaryMin } }, { salaryMax: null, salaryMin: { gte: s.salaryMin } }] });
  if (s.ngo) and.push({ isNgo: true });

  let ranked: Map<string, number> | null = null;
  if (q) {
    // Semantic mode adds jobs with a similar meaning; both modes include word matches and title fragments.
    const semantic = s.mode === "semantic";
    const e = semantic ? await embed(q) : null;
    const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    const floor = e?.model === embeddingModel() && e.model.startsWith("local") ? 0.12 : 0.25;
    const sim = e ? Prisma.sql`CASE WHEN j."embeddingModel" = ${e.model} THEN 1 - (j."embedding" <=> ${e.vector}::vector) ELSE 0 END` : Prisma.sql`0`;
    const rows = await db.$queryRaw<{ id: string; rank: number }[]>`
      SELECT * FROM (
        SELECT j."id", (ts_rank(to_tsvector('english', j."searchText"), websearch_to_tsquery('english', ${q})) * 2
          + CASE WHEN j."title" ILIKE ${like} THEN 1 ELSE 0 END + ${sim})::float8 AS rank,
          (to_tsvector('english', j."searchText") @@ websearch_to_tsquery('english', ${q}) OR j."title" ILIKE ${like} OR o."name" ILIKE ${like} OR ${sim} > ${floor}::float8) AS hit
        FROM "Job" j JOIN "Organization" o ON o."id" = j."orgId"
        WHERE j."status" = 'PUBLISHED' AND j."expiresAt" > now()) t
      WHERE hit ORDER BY rank DESC LIMIT 500`;
    ranked = new Map(rows.map((r) => [r.id, r.rank]));
    and.push({ id: { in: [...ranked.keys()] } });
  }
  const where = { AND: and };
  const total = await db.job.count({ where });
  let jobs: JobCardData[];
  if (ranked && s.sort !== "newest") {
    const ids = (await db.job.findMany({ where, select: { id: true } })).map((x) => x.id).sort((a, b) => ranked!.get(b)! - ranked!.get(a)!).slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const found = await db.job.findMany({ where: { id: { in: ids } }, include: jobCard });
    jobs = ids.flatMap((id) => found.find((f) => f.id === id) ?? []);
  } else jobs = await db.job.findMany({ where, include: jobCard, orderBy: { publishedAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE });
  // At most two labelled sponsored results lead the first page.
  const sponsored = page === 1 ? await db.job.findMany({ where: { AND: [...and, { sponsoredUntil: { gt: new Date() } }] }, include: jobCard, take: 2, orderBy: { sponsoredUntil: "asc" } }) : [];
  return { jobs: [...sponsored, ...jobs.filter((j) => !sponsored.some((x) => x.id === j.id))], total, pages: Math.ceil(total / PAGE_SIZE), page };
}

export async function similarJobs(id: string, take = 4) {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT b."id" FROM "Job" a JOIN "Job" b ON b."id" <> a."id" AND b."embeddingModel" = a."embeddingModel" JOIN "Organization" o ON o."id" = b."orgId" AND o."status" = 'ACTIVE'
    WHERE a."id" = ${id} AND b."status" = 'PUBLISHED' AND b."expiresAt" > now() 
      AND (1 - (a."embedding" <=> b."embedding") > 0.3 OR (a."category" <> '' AND a."category" = b."category"))
    ORDER BY a."embedding" <=> b."embedding" LIMIT ${take}`;
  const jobs = await db.job.findMany({ where: { id: { in: rows.map((r) => r.id) } }, include: jobCard });
  return rows.flatMap((r) => jobs.find((j) => j.id === r.id) ?? []);
}
