import { z } from "zod";
import { isRelatedSkill, normaliseSkill } from "./skills";
import { tokens } from "./text";

/**
 * Transparent, rule-based candidate/job matching.
 *
 * MatchCandidate deliberately has no name, photo, gender, age, nationality,
 * religion, disability or family fields: the scorer cannot use what it cannot
 * see. The score orders lists; it never changes an application's stage.
 */
export const EDUCATION_ORDER = ["NONE", "SECONDARY", "CERTIFICATE", "DIPLOMA", "BACHELOR", "MASTER", "DOCTORATE"] as const;
export type EducationLevel = (typeof EDUCATION_ORDER)[number];
const EDU_LABEL: Record<EducationLevel, string> = { NONE: "No formal requirement", SECONDARY: "Secondary school", CERTIFICATE: "Certificate", DIPLOMA: "Diploma", BACHELOR: "Bachelor's degree", MASTER: "Master's degree", DOCTORATE: "Doctorate" };

export interface MatchCandidate {
  headline: string;
  summary: string;
  skills: string[];
  experiences: { title: string; company: string; industry: string; description: string; start: Date | null; end: Date | null }[];
  education: { level: EducationLevel; label: string }[];
  certifications: string[];
  languages: string[];
  countryCode: string | null;
  city: string;
  preferredCountries: string[];
  preferredIndustries: string[];
  employmentTypes: string[];
  workModes: string[];
  salaryMin: number | null;
  salaryCurrency: string;
}

export interface MatchJob {
  title: string;
  responsibilities: string;
  industry: string;
  requiredSkills: string[];
  preferredSkills: string[];
  minYears: number;
  educationLevel: EducationLevel;
  certifications: string[];
  languages: string[];
  countryCode: string;
  city: string;
  workMode: string;
  employmentType: string;
  salaryMax: number | null;
  salaryCurrency: string;
}

export const FACTORS = {
  skills: "Skills",
  experience: "Relevant experience",
  responsibilities: "Responsibilities",
  education: "Education",
  certifications: "Certifications",
  industry: "Industry",
  location: "Location",
  employment: "Employment type",
  salary: "Salary",
  languages: "Languages",
} as const;
export type FactorKey = keyof typeof FACTORS;

export const weightsSchema = z
  .object(Object.fromEntries(Object.keys(FACTORS).map((k) => [k, z.coerce.number().int().min(0).max(100)])) as Record<FactorKey, z.ZodCoercedNumber>)
  .refine((w) => Object.values(w).some((v) => v > 0), "At least one weight must be above zero");
export type Weights = Record<FactorKey, number>;

export const DEFAULT_WEIGHTS: Weights = { skills: 35, experience: 20, responsibilities: 10, education: 10, certifications: 5, industry: 5, location: 5, employment: 4, salary: 3, languages: 3 };

export interface Factor {
  key: FactorKey;
  label: string;
  weight: number;
  /** 0..1, or null when the job does not specify it or the candidate has not said */
  score: number | null;
  evidence: string[];
  gaps: string[];
}

export interface MatchResult {
  score: number;
  band: "Strong" | "Good" | "Partial" | "Limited";
  factors: Factor[];
  matchedSkills: string[];
  relatedSkills: string[];
  missingSkills: string[];
  relevantYears: number;
  totalYears: number;
  missingRequirements: string[];
  reasons: string[];
  /** share of the weighted criteria that had data on both sides */
  confidence: number;
}

/** Highest score when a job lists required skills and the profile shows none of them, not even related ones. */
export const NO_SKILLS_CAP = 39;
const MONTH = 1000 * 60 * 60 * 24 * 30.4375;

/** Total years covered by date ranges, counting overlapping jobs once. */
export function yearsCovered(ranges: { start: Date | null; end: Date | null }[], now = new Date()): number {
  const iv = ranges
    .filter((r) => r.start && r.start <= now)
    .map((r) => [r.start!.getTime(), Math.min((r.end ?? now).getTime(), now.getTime())] as [number, number])
    .filter(([s, e]) => e >= s)
    .sort((a, b) => a[0] - b[0]);
  let total = 0, cursor = -Infinity;
  for (const [s, e] of iv) {
    if (e <= cursor) continue;
    total += e - Math.max(s, cursor);
    cursor = e;
  }
  return Math.round((total / MONTH / 12) * 10) / 10;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const loose = (a: string, b: string) => {
  const x = tokens(a), y = new Set(tokens(b));
  return x.length > 0 && x.filter((t) => y.has(t)).length / x.length >= 0.6;
};
const plural = (n: number) => `${n} year${n === 1 ? "" : "s"}`;

export function scoreMatch(c: MatchCandidate, j: MatchJob, weights: Weights = DEFAULT_WEIGHTS, now = new Date()): MatchResult {
  const factors: Factor[] = [];
  const add = (key: FactorKey, score: number | null, evidence: string[] = [], gaps: string[] = []) =>
    factors.push({ key, label: FACTORS[key], weight: weights[key] ?? 0, score: score === null ? null : Math.max(0, Math.min(1, score)), evidence, gaps });

  // Skills
  const have = c.skills.map(normaliseSkill);
  const keys = new Set(have.map((s) => s.key));
  const expText = c.experiences.map((e) => ` ${normText(`${e.title} ${e.description}`)} `);
  const judge = (raw: string) => {
    const w = normaliseSkill(raw);
    const where = c.experiences.filter((_, i) => expText[i].includes(` ${normText(w.name)} `)).map((e) => e.title);
    if (keys.has(w.key)) return { name: w.name, value: 1, note: where.length ? `${w.name}: listed, and used as ${where[0]}` : `${w.name}: listed in skills` };
    if (where.length) return { name: w.name, value: 1, note: `${w.name}: mentioned in work as ${where[0]}` };
    const rel = have.find((h) => isRelatedSkill(h.key, w.key));
    if (rel) return { name: w.name, value: 0.5, note: `${w.name}: related experience with ${rel.name}` };
    return { name: w.name, value: 0, note: "" };
  };
  const req = j.requiredSkills.map(judge), pref = j.preferredSkills.map(judge);
  const avg = (xs: { value: number }[]) => xs.reduce((s, x) => s + x.value, 0) / xs.length;
  const matchedSkills = [...req, ...pref].filter((s) => s.value === 1).map((s) => s.name);
  const relatedSkills = [...req, ...pref].filter((s) => s.value === 0.5).map((s) => s.name);
  const missingSkills = req.filter((s) => s.value === 0).map((s) => s.name);
  const skillScore = !req.length && !pref.length ? null : !pref.length ? avg(req) : !req.length ? avg(pref) : avg(req) * 0.8 + avg(pref) * 0.2;
  add("skills", skillScore, [...req, ...pref].filter((s) => s.value).map((s) => s.note), [
    ...missingSkills.map((s) => `No evidence of ${s} (required)`),
    ...pref.filter((s) => !s.value).map((s) => `No evidence of ${s.name} (preferred)`),
  ]);

  // Experience: full credit for relevant years, half for other work
  const wanted = [...j.requiredSkills, ...j.preferredSkills].map((s) => ` ${normText(normaliseSkill(s).name)} `);
  const relevant = c.experiences.filter(
    (e, i) => overlap(tokens(e.title), tokens(j.title)) || wanted.filter((w) => expText[i].includes(w)).length >= Math.min(2, wanted.length || 1),
  );
  const relevantYears = yearsCovered(relevant, now), totalYears = yearsCovered(c.experiences, now);
  const expGaps: string[] = [];
  const undated = c.experiences.filter((e) => !e.start).length;
  if (undated) expGaps.push(`${undated} role${undated > 1 ? "s have" : " has"} no dates, so ${undated > 1 ? "they are" : "it is"} not counted`);
  if (j.minYears > 0) {
    if (relevantYears < j.minYears) expGaps.push(`${plural(relevantYears)} of relevant experience found; ${plural(j.minYears)} requested`);
    add("experience", (relevantYears + (totalYears - relevantYears) * 0.5) / j.minYears, relevant.map((e) => `${e.title}${e.company ? `, ${e.company}` : ""}`), expGaps);
  } else {
    add("experience", c.experiences.length ? (relevant.length ? 1 : 0.6) : null, relevant.map((e) => `${e.title}${e.company ? `, ${e.company}` : ""}`), expGaps);
  }

  // Responsibilities: share of the job's key terms that appear in the candidate's work history
  const terms = [...new Set(tokens(j.responsibilities))];
  const work = new Set(tokens(c.experiences.map((e) => `${e.title} ${e.description}`).join(" ")));
  if (terms.length < 4 || !work.size) add("responsibilities", null);
  else {
    const hits = terms.filter((t) => work.has(t));
    const share = hits.length / terms.length;
    add("responsibilities", share / 0.5, hits.length ? [`${hits.length} of ${terms.length} key terms from the duties appear in the work history`] : [], share < 0.15 ? ["Work history describes few of the listed duties"] : []);
  }

  // Education
  const rank = (l: EducationLevel) => EDUCATION_ORDER.indexOf(l);
  const best = [...c.education].sort((a, b) => rank(b.level) - rank(a.level))[0];
  if (j.educationLevel === "NONE") add("education", null);
  else if (!best) add("education", 0, [], [`No education listed; ${EDU_LABEL[j.educationLevel]} requested`]);
  else {
    const d = rank(best.level) - rank(j.educationLevel);
    add("education", d >= 0 ? 1 : d === -1 ? 0.6 : 0.25, [best.label], d < 0 ? [`${EDU_LABEL[j.educationLevel]} requested; highest listed is ${EDU_LABEL[best.level]}`] : []);
  }

  // Certifications and languages
  const listFactor = (key: FactorKey, wantedList: string[], haveList: string[], test: (a: string, b: string) => boolean) => {
    if (!wantedList.length) return add(key, null);
    const hit = wantedList.filter((w) => haveList.some((h) => test(w, h)));
    add(key, hit.length / wantedList.length, hit, wantedList.filter((w) => !hit.includes(w)).map((w) => `${w} not listed`));
  };
  listFactor("certifications", j.certifications, c.certifications, loose);
  listFactor("languages", j.languages, c.languages, same);

  // Industry
  if (!j.industry) add("industry", null);
  else {
    const worked = c.experiences.filter((e) => e.industry && same(e.industry, j.industry));
    const prefers = c.preferredIndustries.some((i) => same(i, j.industry));
    if (!worked.length && !prefers && !c.experiences.some((e) => e.industry) && !c.preferredIndustries.length) add("industry", null);
    else add("industry", worked.length ? 1 : prefers ? 0.6 : 0.2, worked.length ? [`Worked in ${j.industry}`] : prefers ? [`Interested in ${j.industry}`] : [], worked.length ? [] : [`No listed work in ${j.industry}`]);
  }

  // Location: only the candidate's own preferences and current base
  if (j.workMode === "REMOTE") add("location", 1, ["Remote role"]);
  else if (!c.countryCode && !c.preferredCountries.length) add("location", null);
  else {
    const inCity = c.countryCode === j.countryCode && !!j.city && same(c.city, j.city);
    const wants = c.preferredCountries.includes(j.countryCode);
    const inCountry = c.countryCode === j.countryCode;
    add("location", inCity ? 1 : wants ? 0.9 : inCountry ? 0.8 : 0.1, inCity ? [`Based in ${j.city}`] : wants ? ["Job is in a preferred country"] : inCountry ? ["Based in the same country"] : [], inCity || wants || inCountry ? [] : ["Job is outside the preferred countries"]);
  }

  // Employment type and work mode preferences
  const parts: number[] = [], empGaps: string[] = [];
  if (c.employmentTypes.length) {
    const ok = c.employmentTypes.includes(j.employmentType);
    parts.push(ok ? 1 : 0);
    if (!ok) empGaps.push("Employment type differs from stated preference");
  }
  if (c.workModes.length) {
    const ok = c.workModes.includes(j.workMode);
    parts.push(ok ? 1 : 0);
    if (!ok) empGaps.push("Work arrangement differs from stated preference");
  }
  add("employment", parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null, parts.includes(1) ? ["Fits stated work preferences"] : [], empGaps);

  // Salary is compared only in the same currency
  if (c.salaryMin && j.salaryMax && c.salaryCurrency === j.salaryCurrency) {
    const ok = c.salaryMin <= j.salaryMax;
    add("salary", ok ? 1 : j.salaryMax / c.salaryMin - 0.2, ok ? ["Range meets the stated expectation"] : [], ok ? [] : ["Range is below the stated expectation"]);
  } else add("salary", null);

  const usable = factors.filter((f) => f.score !== null && f.weight > 0);
  const totalWeight = factors.reduce((s, f) => s + f.weight, 0);
  const usedWeight = usable.reduce((s, f) => s + f.weight, 0);
  const raw = usedWeight ? Math.round((usable.reduce((s, f) => s + f.score! * f.weight, 0) / usedWeight) * 100) : 0;
  // Location, education and preferences alone cannot make someone a match for a job whose skills they do not show.
  const capped = (weights.skills ?? 0) > 0 && req.length > 0 && req.every((s) => s.value === 0) && raw > NO_SKILLS_CAP;
  const score = capped ? NO_SKILLS_CAP : raw;

  const by = (k: FactorKey) => factors.find((f) => f.key === k)!;
  const missingRequirements = [
    ...missingSkills.map((s) => `${s} (required skill)`),
    ...(j.minYears > relevantYears ? [`${plural(j.minYears)} of relevant experience`] : []),
    ...(["education", "certifications", "languages"] as const).flatMap((k) => ((by(k).score ?? 1) < 1 ? by(k).gaps : [])),
  ];
  const reasons: string[] = [];
  if (capped) reasons.push(`None of the required skills are shown, so the score is limited to ${NO_SKILLS_CAP}%`);
  if (matchedSkills.length) reasons.push(`Matches ${matchedSkills.length} of ${req.length + pref.length} listed skills: ${matchedSkills.slice(0, 5).join(", ")}`);
  if (relevant.length && relevantYears) reasons.push(`${plural(relevantYears)} of relevant experience, including ${relevant[0].title}`);
  if ((by("education").score ?? 0) === 1) reasons.push(`Meets the education requirement with ${best!.label}`);
  if ((by("industry").score ?? 0) === 1) reasons.push(`Has worked in ${j.industry}`);
  if ((by("location").score ?? 0) >= 0.8) reasons.push(by("location").evidence[0]);

  return {
    score,
    band: score >= 80 ? "Strong" : score >= 60 ? "Good" : score >= 40 ? "Partial" : "Limited",
    factors, matchedSkills, relatedSkills, missingSkills, relevantYears, totalYears, missingRequirements, reasons,
    confidence: totalWeight ? Math.round((usedWeight / totalWeight) * 100) / 100 : 0,
  };
}

const normText = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").replace(/\.(?=\s|$)/g, "").trim();
const GENERIC_TITLE = new Set(tokens("officer manager assistant senior junior head lead specialist coordinator associate director supervisor staff intern consultant"));
function overlap(a: string[], b: string[]) {
  const s = new Set(b.filter((t) => !GENERIC_TITLE.has(t)));
  return a.some((t) => s.has(t));
}
