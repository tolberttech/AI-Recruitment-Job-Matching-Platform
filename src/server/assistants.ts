import { z } from "zod";
import { EDUCATION, EMPLOYMENT_TYPES, LEVELS, WORK_MODES } from "@/domain/labels";
import type { MatchResult } from "@/domain/matching";
import { findSkills, normaliseSkill, skillKey } from "@/domain/skills";
import type { Prisma } from "@/generated/prisma/client";
import { asData, runAi } from "./ai/run";
import { orgApplication } from "./applications";
import { entitlements, requireFeature, type Entitlements } from "./billing";
import { fullProfile, profileText } from "./candidates";
import { db } from "./db";
import { AppError, notFound } from "./errors";
import { jobsForCandidate, matchOne, type FullProfile } from "./matching";
import { rateLimit } from "./ratelimit";

// ───────────── Employer: job description ─────────────

export const jdInput = z.object({
  title: z.string().trim().min(3, "Enter a job title").max(120), department: z.string().max(80).default(""), industry: z.string().max(80).default(""), location: z.string().max(120).default(""),
  qualifications: z.string().max(2000).default(""), skills: z.string().max(1000).default(""), responsibilities: z.string().max(3000).default(""), salary: z.string().max(80).default(""),
  level: z.string().max(30).default("MID"), employmentType: z.string().max(30).default("FULL_TIME"), workMode: z.string().max(30).default("ONSITE"),
});
const jdSchema = z.object({
  titleSuggestions: z.array(z.string()), description: z.string(), responsibilities: z.array(z.string()), requiredQualifications: z.array(z.string()), preferredQualifications: z.array(z.string()),
  requiredSkills: z.array(z.string()), preferredSkills: z.array(z.string()), evaluationCriteria: z.array(z.string()), interviewQuestions: z.array(z.string()), applicationInstructions: z.string(),
});
export type JobDraft = z.infer<typeof jdSchema>;
const lines = (s: string) => s.split(/\n|;/).map((x) => x.replace(/^\s*[•*-]\s*/, "").trim()).filter(Boolean);
const NO_FEE = "Apply through AI Talent Africa with an up-to-date CV. We never ask applicants to pay a fee at any stage.";

export async function draftJob(userId: string, orgId: string, raw: unknown) {
  await rateLimit(`ai:${userId}`, 60, 3600);
  const v = jdInput.parse(raw);
  const type = EMPLOYMENT_TYPES[v.employmentType as keyof typeof EMPLOYMENT_TYPES]?.toLowerCase() ?? "full-time", mode = WORK_MODES[v.workMode as keyof typeof WORK_MODES]?.toLowerCase() ?? "on-site", level = LEVELS[v.level as keyof typeof LEVELS] ?? "Mid level";
  return runAi<JobDraft>({
    feature: "job_description", userId, billTo: { orgId }, schema: jdSchema,
    task: `Write an inclusive, professional job advert from the employer's notes. Expand the notes into clear duties, but do not invent facts about the employer, pay or benefits. Put anything you add beyond the notes under preferred, not required. Interview questions must be job-related and lawful. evaluationCriteria are observable, job-related criteria for an interview scorecard (4 to 6 short phrases). End applicationInstructions with: "${NO_FEE}"`,
    prompt: asData("notes", { ...v, level, employmentType: type, workMode: mode }),
    local: () => {
      const skills = v.skills.split(/[,\n]/).map((s) => s.trim()).filter(Boolean), duties = lines(v.responsibilities), quals = lines(v.qualifications);
      const where = [v.location && `based in ${v.location}`, v.department && `in the ${v.department} team`].filter(Boolean).join(", ");
      return {
        titleSuggestions: [v.title],
        description: `We are recruiting a ${v.title}${where ? `, ${where}` : ""}. This is a ${type}, ${mode} position at ${level.toLowerCase()}.${v.industry ? ` The role is in ${v.industry.toLowerCase()}.` : ""}${duties.length ? `\n\nThe main focus of the role is to ${duties[0].charAt(0).toLowerCase()}${duties[0].slice(1).replace(/\.$/, "")}.` : ""}${v.salary ? `\n\nSalary: ${v.salary}.` : ""}\n\nWe welcome applications from all qualified people and assess every applicant on job-related criteria.`,
        responsibilities: duties, requiredQualifications: quals, preferredQualifications: [], requiredSkills: skills, preferredSkills: [],
        evaluationCriteria: [...skills.slice(0, 4).map((s) => `Practical use of ${s}`), "Understanding of the role", "Clear examples from past work"],
        interviewQuestions: [...skills.slice(0, 5).map((s) => `Tell us about a time you used ${s} at work. What was the result?`), ...duties.slice(0, 3).map((d) => `How would you approach this duty: ${d.replace(/\.$/, "")}?`)],
        applicationInstructions: NO_FEE,
      };
    },
  });
}

// ───────────── Employer: screening ─────────────

const screeningSchema = z.object({
  overview: z.string(), evidence: z.array(z.object({ requirement: z.string(), finding: z.enum(["Met", "Partly met", "Not evidenced"]), quote: z.string() })),
  missingInformation: z.array(z.string()), interviewQuestions: z.array(z.string()),
});
export type Screening = z.infer<typeof screeningSchema> & { engine: string; note?: string; createdAt: string };

/** Drops any quote that is not literally in the candidate's own material. */
export function verifyQuotes<T extends { evidence: { finding: string; quote: string }[] }>(s: T, source: string): T {
  const hay = skillKey(source);
  return { ...s, evidence: s.evidence.map((e) => (e.quote && !hay.includes(skillKey(e.quote)) ? { ...e, quote: "", finding: e.finding === "Met" ? "Not evidenced" : e.finding } : e)) };
}

export async function screenApplication(userId: string, orgId: string, ent: Entitlements, id: string): Promise<Screening> {
  requireFeature(ent, "aiScreening", "AI screening assistance");
  await rateLimit(`ai:${userId}`, 60, 3600);
  const a = await orgApplication(orgId, id);
  if (a.withdrawnAt) throw new AppError("This application was withdrawn.");
  const p = await fullProfile(a.profileId), m = await matchOne(p, a.job);
  const source = profileText(p);
  const req = a.job.skills.filter((s) => s.required).map((s) => s.name);
  const r = await runAi({
    feature: "screening", userId, billTo: { orgId }, schema: screeningSchema, allowExternal: !!a.profile.aiConsentAt,
    task: `Help a recruiter read one application. Compare the candidate's material with each job requirement. For every requirement give a finding and an exact quote copied from the candidate's material (empty string when there is none). List information a recruiter should ask about, and up to six job-related interview questions. The overview is three neutral sentences about job-related experience. Do not score, rank, or say whether to proceed.`,
    prompt: `${asData("job", { title: a.job.title, skills: req, minYears: a.job.minYears, education: a.job.educationLevel, certifications: a.job.certifications, languages: a.job.languages, responsibilities: a.job.responsibilities })}\n${asData("candidate", source)}`,
    local: () => localScreening(p, a.job.title, m, req),
  });
  const result: Screening = { ...verifyQuotes(r.data, source), engine: r.engine, note: r.note, createdAt: new Date().toISOString() };
  await db.application.update({ where: { id }, data: { aiSummary: result as unknown as Prisma.InputJsonValue, match: m as unknown as Prisma.InputJsonValue, matchScore: m.score } });
  return result;
}

function localScreening(p: FullProfile, title: string, m: MatchResult, required: string[]): z.infer<typeof screeningSchema> {
  const sentences = p.experiences.flatMap((e) => e.description.split(/\n|(?<=\.)\s/)).map((s) => s.trim()).filter(Boolean);
  const latest = p.experiences[0];
  const evidence = required.map((name) => {
    const key = normaliseSkill(name).key;
    const quote = sentences.find((s) => findSkills(s).some((x) => skillKey(x) === key) || skillKey(s).includes(key)) ?? "";
    const finding = m.matchedSkills.includes(normaliseSkill(name).name) ? "Met" : m.relatedSkills.includes(normaliseSkill(name).name) ? "Partly met" : "Not evidenced";
    return { requirement: name, finding: finding as "Met", quote: quote || (finding === "Met" ? normaliseSkill(name).name : "") };
  });
  return {
    overview: [p.headline && `Profile headline: ${p.headline}.`, latest && `Most recent role: ${latest.title}${latest.company ? ` at ${latest.company}` : ""}.`, `${m.totalYears} years of dated work history, of which ${m.relevantYears} relate to ${title}.`].filter(Boolean).join(" "),
    evidence,
    missingInformation: [...m.missingRequirements.map((x) => `Not shown: ${x}`), ...p.experiences.filter((e) => !e.startDate).map((e) => `Dates for ${e.title}`), ...(p.educations.length ? [] : ["Education history"])],
    interviewQuestions: [...m.missingSkills.slice(0, 3).map((s) => `Your profile does not mention ${s}. What experience do you have with it?`), ...m.matchedSkills.slice(0, 3).map((s) => `Describe a piece of work where ${s} made the difference.`)],
  };
}

const kitSchema = z.object({ criteria: z.array(z.string()), questions: z.array(z.string()) });
export async function interviewKit(userId: string, orgId: string, applicationId: string) {
  await rateLimit(`ai:${userId}`, 60, 3600);
  const a = await orgApplication(orgId, applicationId);
  const skills = a.job.skills.map((s) => s.name);
  return runAi({
    feature: "interview_kit", userId, billTo: { orgId }, schema: kitSchema,
    task: "Prepare a structured interview for this job: four to six observable, job-related scoring criteria (short phrases) and eight questions. Every candidate for the job should be asked the same questions.",
    prompt: asData("job", { title: a.job.title, skills, responsibilities: a.job.responsibilities, qualifications: a.job.qualifications }),
    local: () => ({ criteria: [...skills.slice(0, 4).map((s) => `Practical use of ${s}`), "Understanding of the role", "Clear examples from past work"], questions: [...skills.slice(0, 5).map((s) => `Tell us about a time you used ${s}. What did you do and what was the result?`), ...lines(a.job.responsibilities).slice(0, 3).map((d) => `How would you approach: ${d}?`)] }),
  });
}

// ───────────── Candidate assistant ─────────────

/** Skills a draft claims that the profile does not list. Shown to the candidate as a warning. */
export const unsupportedSkills = (draft: string, p: FullProfile) => {
  const known = new Set([...p.skills.map((s) => s.key), ...findSkills(profileText(p)).map(skillKey)]);
  return findSkills(draft, true).filter((s) => !known.has(skillKey(s)));
};

export async function coverLetter(userId: string, profileId: string, jobId: string) {
  requireFeature(await entitlements({ userId }), "advancedMatching", "Cover letter assistance");
  await rateLimit(`ai:${userId}`, 60, 3600);
  const [p, job] = await Promise.all([fullProfile(profileId), db.job.findFirst({ where: { id: jobId, status: "PUBLISHED" }, include: { skills: true, org: true } })]);
  if (!job) throw notFound("Job");
  const m = await matchOne(p, job);
  const r = await runAi({
    feature: "cover_letter", userId, billTo: { userId }, schema: z.object({ letter: z.string() }), allowExternal: !!p.aiConsentAt,
    task: "Write a cover letter of 180 to 260 words in the first person, using only experience in the candidate's material. Name the most relevant evidence for this job. If a requirement is not met, do not claim it. No placeholder text, no address block. Start with \"Dear Hiring Team,\" and end with \"Yours faithfully,\".",
    prompt: `${asData("job", { title: job.title, employer: job.org.name, description: job.description, responsibilities: job.responsibilities, skills: job.skills.map((s) => s.name) })}\n${asData("candidate", profileText(p))}`,
    local: () => {
      const e = p.experiences[0], best = p.experiences.find((x) => m.matchedSkills.some((s) => skillKey(x.description).includes(skillKey(s)))) ?? e;
      const proof = best?.description.split("\n").find(Boolean);
      return { letter: ["Dear Hiring Team,", `I am applying for the ${job.title} position at ${job.org.name}.${e ? ` I ${e.current ? "currently work" : "most recently worked"} as ${e.title}${e.company ? ` at ${e.company}` : ""}.` : ""}`, m.matchedSkills.length ? `Your advert asks for ${m.matchedSkills.slice(0, 4).join(", ")}, which I have used in my work.${m.relevantYears ? ` I have ${m.relevantYears} years of relevant experience.` : ""}` : "", proof ? `As ${best!.title}, my work included the following: ${proof.replace(/\.$/, "")}.` : "", "I would welcome the chance to discuss how I can contribute to your team. Thank you for considering my application.", "Yours faithfully,"].filter(Boolean).join("\n\n") };
    },
  });
  return { ...r, warnings: unsupportedSkills(r.data.letter, p) };
}

/** Skills most often missing across the candidate's best matches. */
export async function skillDemand(profileId: string) {
  const top = await jobsForCandidate(profileId, 40);
  const n = new Map<string, number>();
  for (const { match } of top.filter((x) => x.match.score >= 35)) for (const s of match.missingSkills) n.set(s, (n.get(s) ?? 0) + 1);
  return [...n].map(([skill, jobs]) => ({ skill, jobs })).sort((a, b) => b.jobs - a.jobs).slice(0, 8);
}

const chatSchema = z.object({ reply: z.string(), jobIds: z.array(z.string()) });

export async function askAssistant(userId: string, profileId: string, question: string) {
  await rateLimit(`ai:${userId}`, 40, 3600);
  const q = z.string().trim().min(2, "Type a question").max(1500).parse(question);
  const ent = await entitlements({ userId });
  const [p, matches, apps, demand, history] = await Promise.all([
    fullProfile(profileId), jobsForCandidate(profileId, 25),
    db.application.findMany({ where: { profileId }, include: { stage: true, job: { include: { org: { select: { name: true } } } }, interviews: { where: { startsAt: { gt: new Date() }, status: { in: ["SCHEDULED", "CONFIRMED"] } } } }, orderBy: { updatedAt: "desc" }, take: 10 }),
    skillDemand(profileId), db.assistantMessage.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 8 }),
  ]);
  const r = await runAi({
    feature: "assistant", userId, billTo: { userId }, schema: chatSchema, allowExternal: !!p.aiConsentAt,
    task: "You are a career assistant for one job seeker in Africa. Answer their question using the supplied profile, matches and applications. Be specific and concise (under 300 words, plain text, short paragraphs or \"- \" lists). When you mention jobs from the matches, put their ids in jobIds and never invent a job. When you rewrite CV text, use only facts from the profile and mark missing figures as [add number]. You cannot submit applications; the person reviews and sends everything themselves. Warn against paying recruitment fees when relevant.",
    prompt: [asData("profile", profileText(p)), asData("matches", matches.slice(0, 12).map(({ job, match }) => ({ id: job.id, title: job.title, employer: job.org.name, city: job.city, country: job.countryCode, workMode: job.workMode, score: match.score, missing: match.missingRequirements }))), asData("applications", apps.map((a) => ({ job: a.job.title, employer: a.job.org.name, stage: a.stage.name, interviews: a.interviews.map((i) => i.startsAt) }))), asData("skills_often_requested", demand), asData("earlier_messages", history.reverse().map((h) => ({ role: h.role, content: h.content }))), asData("question", q)].join("\n"),
    local: () => localAnswer(q, p, matches, apps, demand, ent.limits.advancedMatching),
  });
  const valid = new Set(matches.map((m) => m.job.id));
  const ids = r.data.jobIds.filter((x) => valid.has(x)).slice(0, 6);
  const now = Date.now();
  await db.assistantMessage.createMany({ data: [{ userId, role: "user", content: q, createdAt: new Date(now) }, { userId, role: "assistant", content: r.data.reply + (ids.length ? `\n[[jobs:${ids.join(",")}]]` : ""), engine: r.engine, createdAt: new Date(now + 1) }] });
}

type Matches = Awaited<ReturnType<typeof jobsForCandidate>>;
function localAnswer(q: string, p: FullProfile, matches: Matches, apps: { stage: { name: string }; job: { title: string; org: { name: string } }; interviews: { startsAt: Date }[] }[], demand: { skill: string; jobs: number }[], premium: boolean): z.infer<typeof chatSchema> {
  const t = q.toLowerCase();
  const show = (list: Matches, lead: string, none: string) => (list.length ? { reply: `${lead}\n${list.map(({ job, match }) => `- ${job.title}, ${job.org.name}: ${match.score}% match. ${match.reasons[0] ?? ""}`).join("\n")}`, jobIds: list.map((x) => x.job.id) } : { reply: none, jobIds: [] });
  if (/\b(status|my application|applied|heard back)\b/.test(t)) return { reply: apps.length ? `Your latest applications:\n${apps.map((a) => `- ${a.job.title}, ${a.job.org.name}: ${a.stage.name}${a.interviews.length ? " (interview scheduled)" : ""}`).join("\n")}` : "You have not applied for a job yet.", jobIds: [] };
  if (/cover letter/.test(t)) return { reply: `Open the job, choose Apply, then "Draft a cover letter". The draft uses only your profile, and you edit it before sending.${premium ? "" : " Cover letter drafts are part of Premium."}`, jobIds: matches.slice(0, 3).map((m) => m.job.id) };
  if (/interview/.test(t)) {
    const e = p.experiences[0], next = apps.find((a) => a.interviews.length);
    return { reply: [next ? `Your next interview is for ${next.job.title} at ${next.job.org.name}.` : "Here is a way to prepare.", "", "Practise these questions aloud, using one real example for each:", ...(p.skills.slice(0, 3).map((s) => `- Tell us about a time you used ${s.name}. What was the result?`)), `- Why does this role fit your experience${e ? ` as ${e.title}` : ""}?`, "- Describe a problem at work and how you solved it.", "", "For each answer, cover the situation, what you did, and what changed. Have two questions ready for the employer. A genuine employer never asks you to pay for an interview."].join("\n"), jobIds: [] };
  }
  if (/\b(skills?|learn|develop|course|gap)\b/.test(t)) return { reply: demand.length ? `Across your closest job matches, these required skills are missing from your profile most often:\n${demand.slice(0, 6).map((d) => `- ${d.skill}: ${d.jobs} job${d.jobs > 1 ? "s" : ""}`).join("\n")}\n\nIf you already have one of them, add it to your profile. Otherwise start with the first.` : "Your profile covers the required skills in your current matches. Add more detail to your work history to widen your options.", jobIds: [] };
  if (/\b(cv|resume|profile|summary|improve)\b/.test(t)) {
    const tips = [!p.summary && "Add a two or three sentence summary.", ...p.experiences.filter((e) => !e.description).map((e) => `Describe what you did as ${e.title}.`), ...p.experiences.filter((e) => e.description && !/\d/.test(e.description)).map((e) => `Add a real number to ${e.title}: people served, money handled or time saved.`), p.skills.length < 8 && "List more of the skills you use at work.", !p.languages.length && "Add your languages."].filter(Boolean);
    return { reply: tips.length ? `The most useful changes to make:\n${tips.slice(0, 6).map((x) => `- ${x}`).join("\n")}` : "Your profile is in good shape. Tailor the summary to each job by leading with the most relevant experience.", jobIds: [] };
  }
  if (/remote/.test(t)) return show(matches.filter((m) => m.job.workMode === "REMOTE").slice(0, 5), "Remote jobs that fit your profile best:", "No remote job matches your profile right now. Save a search with the Remote filter to get an alert.");
  if (/\b(jobs?|vacanc|match|work|find|career|role)\b/.test(t)) return show(matches.slice(0, 5), "The jobs that fit your profile best:", "There are no matching jobs yet. Complete your profile and save a search to get alerts.");
  return { reply: `I can help with:\n- finding jobs that match your qualifications\n- skills to develop next\n- improving your CV\n- preparing for an interview\n- the status of your applications\n\nYour profile: ${EDUCATION[p.educations[0]?.level ?? "NONE"]}, ${p.skills.length} skills, ${p.experiences.length} roles.`, jobIds: [] };
}
