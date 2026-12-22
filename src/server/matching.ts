import { scoreMatch, weightsSchema, type MatchCandidate, type MatchJob, type MatchResult, type Weights } from "@/domain/matching";
import { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { getDefaultWeights } from "./settings";

export const profileParts = { educations: true, experiences: { orderBy: { startDate: "desc" } }, skills: true, certifications: true, languages: true, projects: true } satisfies Prisma.CandidateProfileInclude;
export type FullProfile = Prisma.CandidateProfileGetPayload<{ include: typeof profileParts }>;
export type JobWithSkills = Prisma.JobGetPayload<{ include: { skills: true } }>;

export const toMatchCandidate = (p: FullProfile): MatchCandidate => ({
  headline: p.headline, summary: p.summary, skills: p.skills.map((s) => s.name),
  experiences: p.experiences.map((e) => ({ title: e.title, company: e.company, industry: e.industry, description: e.description, start: e.startDate, end: e.current ? null : (e.endDate ?? e.startDate) })),
  education: p.educations.map((e) => ({ level: e.level, label: [e.degree, e.institution].filter(Boolean).join(", ") })),
  certifications: p.certifications.map((c) => c.name), languages: p.languages.map((l) => l.name),
  countryCode: p.countryCode, city: p.city, preferredCountries: p.preferredCountries, preferredIndustries: p.preferredIndustries,
  employmentTypes: p.employmentTypes, workModes: p.workModes, salaryMin: p.salaryMin, salaryCurrency: p.salaryCurrency,
});

export const toMatchJob = (j: JobWithSkills): MatchJob => ({
  title: j.title, responsibilities: j.responsibilities || j.description, industry: j.industry,
  requiredSkills: j.skills.filter((s) => s.required).map((s) => s.name), preferredSkills: j.skills.filter((s) => !s.required).map((s) => s.name),
  minYears: j.minYears, educationLevel: j.educationLevel, certifications: j.certifications, languages: j.languages,
  countryCode: j.countryCode, city: j.city, workMode: j.workMode, employmentType: j.employmentType, salaryMax: j.salaryMax ?? j.salaryMin, salaryCurrency: j.salaryCurrency,
});

export function weightsFor(job: { weights: unknown }, defaults: Weights): Weights {
  const p = weightsSchema.safeParse(job.weights);
  return p.success ? p.data : defaults;
}

export async function matchOne(p: FullProfile, j: JobWithSkills): Promise<MatchResult> {
  return scoreMatch(toMatchCandidate(p), toMatchJob(j), weightsFor(j, await getDefaultWeights()));
}

export const liveJob = (): Prisma.JobWhereInput => ({ status: "PUBLISHED", expiresAt: { gt: new Date() }, org: { status: "ACTIVE" } });

/**
 * Two stages: the database narrows to jobs sharing skills or similar text, then
 * the transparent scorer ranks them.
 */
export async function jobsForCandidate(profileId: string, limit = 20, since?: Date) {
  const p = await db.candidateProfile.findUniqueOrThrow({ where: { id: profileId }, include: profileParts });
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT j."id" FROM "Job" j JOIN "Organization" o ON o."id" = j."orgId" AND o."status" = 'ACTIVE'
    LEFT JOIN "CandidateProfile" c ON c."id" = ${profileId}
    WHERE j."status" = 'PUBLISHED' AND j."expiresAt" > now()
      AND NOT EXISTS (SELECT 1 FROM "Application" a WHERE a."jobId" = j."id" AND a."profileId" = ${profileId})
    ORDER BY (SELECT count(*) FROM "JobSkill" s JOIN "CandidateSkill" cs ON cs."key" = s."key" AND cs."profileId" = ${profileId} WHERE s."jobId" = j."id")
      + CASE WHEN j."embeddingModel" = c."embeddingModel" THEN COALESCE(2 * (1 - (j."embedding" <=> c."embedding")), 0) ELSE 0 END DESC, j."publishedAt" DESC
    LIMIT 200`;
  const [jobs, w] = await Promise.all([
    db.job.findMany({ where: { id: { in: rows.map((r) => r.id) }, ...(since ? { publishedAt: { gt: since } } : {}) }, include: { skills: true, org: { select: { name: true, slug: true, verification: true } } } }),
    getDefaultWeights(),
  ]);
  const c = toMatchCandidate(p);
  return jobs.map((job) => ({ job, match: scoreMatch(c, toMatchJob(job), weightsFor(job, w)) })).filter((x) => x.match.score >= 40).sort((a, b) => b.match.score - a.match.score).slice(0, limit);
}

/** Discoverable candidates for a job. Private profiles are never read. */
export async function candidatesForJob(job: JobWithSkills, limit = 30) {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT c."id" FROM "CandidateProfile" c JOIN "User" u ON u."id" = c."userId" AND u."status" = 'ACTIVE'
    LEFT JOIN "Job" j ON j."id" = ${job.id}
    WHERE c."published" AND c."visibility" = 'SEARCHABLE'
    ORDER BY (SELECT count(*) FROM "CandidateSkill" cs JOIN "JobSkill" s ON s."key" = cs."key" AND s."jobId" = ${job.id} WHERE cs."profileId" = c."id")
      + CASE WHEN j."embeddingModel" = c."embeddingModel" THEN COALESCE(2 * (1 - (j."embedding" <=> c."embedding")), 0) ELSE 0 END DESC
    LIMIT 200`;
  const [profiles, w] = await Promise.all([db.candidateProfile.findMany({ where: { id: { in: rows.map((r) => r.id) } }, include: { ...profileParts, user: { select: { name: true } } } }), getDefaultWeights()]);
  const mj = toMatchJob(job), weights = weightsFor(job, w);
  return profiles.map((profile) => ({ profile, match: scoreMatch(toMatchCandidate(profile), mj, weights) })).sort((a, b) => b.match.score - a.match.score).slice(0, limit);
}
