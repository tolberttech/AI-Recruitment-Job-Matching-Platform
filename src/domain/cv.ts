import { z } from "zod";
import { findSkills, normaliseSkill, skillKey } from "./skills";
import { EDUCATION_ORDER, type EducationLevel } from "./matching";

/** Structured CV. Every field is copied from the document; nothing may be inferred. */
export const cvSchema = z.object({
  headline: z.string(),
  summary: z.string(),
  phone: z.string(),
  city: z.string(),
  skills: z.array(z.string()),
  experiences: z.array(z.object({
    title: z.string(), company: z.string(), location: z.string(),
    start: z.string().describe("YYYY-MM or empty"), end: z.string().describe("YYYY-MM or empty"), current: z.boolean(), description: z.string(),
  })),
  education: z.array(z.object({
    institution: z.string(), degree: z.string(), field: z.string(), level: z.enum(EDUCATION_ORDER),
    startYear: z.number().int().nullable(), endYear: z.number().int().nullable(),
  })),
  certifications: z.array(z.object({ name: z.string(), issuer: z.string(), year: z.number().int().nullable() })),
  languages: z.array(z.object({ name: z.string(), level: z.string() })),
});
export type ParsedCv = z.infer<typeof cvSchema>;

const SECTIONS: [keyof typeof SECTION_RE, RegExp][] = [];
const SECTION_RE = {
  summary: /^(professional |career |personal |executive )?(summary|profile|objective|statement|about me)$/,
  experience: /^(professional |work |employment |relevant |career )?(experience|history|employment)( history)?$/,
  education: /^(education|academic|educational)( and training| background| qualifications?| history)?$|^qualifications$/,
  skills: /^(key |technical |core |professional |soft |computer |it )?(skills|competenc(y|ies)|expertise)( and competencies| and expertise| summary)?$/,
  certifications: /^(professional )?(certifications?|certificates|licen[cs]es|training|trainings)( and (training|trainings|certifications?|certificates|licen[cs]es))?$/,
  languages: /^languages?( skills| proficiency)?$/,
  other: /^(references?|referees|hobbies|interests|projects|publications|awards|volunteer(ing)?( experience)?|personal (details|information|data)|contact( details| information)?|declaration|achievements)$/,
};
for (const k of Object.keys(SECTION_RE) as (keyof typeof SECTION_RE)[]) SECTIONS.push([k, SECTION_RE[k]]);

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const D = String.raw`(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?\s+|(?:0?[1-9]|1[0-2])\s*[/.]\s*)?(?:19|20)\d{2}`;
const RANGE = new RegExp(String.raw`(${D})\s*(?:-|–|—|to|until)\s*(${D}|present|current|now|date|to date|ongoing|till date)`, "i");
const BULLET = /^\s*[•●▪◦‣*·–-]\s+/;

function toMonth(s: string, end = false): string {
  const year = s.match(/(?:19|20)\d{2}/)?.[0];
  if (!year) return "";
  const m = s.toLowerCase().match(/[a-z]{3}/)?.[0];
  const num = s.match(/^\s*(\d{1,2})\s*[/.]/)?.[1];
  const idx = m ? MONTHS.indexOf(m) + 1 : num ? +num : end ? 12 : 1;
  return `${year}-${String(idx || 1).padStart(2, "0")}`;
}

export function educationLevelOf(text: string): EducationLevel {
  const t = text.toLowerCase();
  if (/\b(ph\.?\s?d|doctorate|doctor of)\b/.test(t)) return "DOCTORATE";
  if (/\b(master'?s?|m\.?sc|mba|m\.?a|m\.?ed|mph|llm|m\.?eng|mphil)\b/.test(t)) return "MASTER";
  if (/\b(bachelor'?s?|b\.?sc|b\.?a|b\.?ed|b\.?eng|b\.?tech|bba|llb|mbbs|b\.?com|undergraduate degree|hons)\b/.test(t)) return "BACHELOR";
  if (/\b(diploma|hnd|ond|associate degree|a\.?a\.? degree)\b/.test(t)) return "DIPLOMA";
  if (/\b(wassce|waec|ssce|neco|high school|secondary|senior high|o.?level|a.?level|gcse)\b/.test(t)) return "SECONDARY";
  if (/\b(certificate|vocational|tvet)\b/.test(t)) return "CERTIFICATE";
  return "NONE";
}

const LANGS = ["English", "French", "Portuguese", "Arabic", "Swahili", "Hausa", "Yoruba", "Igbo", "Twi", "Akan", "Ewe", "Ga", "Krio", "Mende", "Temne", "Limba", "Mandinka", "Wolof", "Fula", "Pulaar", "Jola", "Kpelle", "Bassa", "Vai", "Grebo", "Lorma", "Amharic", "Zulu", "Xhosa", "Afrikaans", "Shona", "Kinyarwanda", "Luganda", "Lingala", "Somali", "Oromo", "Spanish", "German", "Chinese", "Mandarin", "Pidgin"];
export const LANGUAGE_NAMES = [...LANGS].sort();

/**
 * Deterministic CV parser: used when no AI provider is configured, when the
 * candidate has not consented to external processing, or when the AI call fails.
 * It favours omission over guessing; candidates review the result either way.
 */
export function parseCvLocally(raw: string): ParsedCv {
  const lines = raw.replace(/\r/g, "").replace(/\u00a0/g, " ").split("\n").map((l) => l.replace(/\s+$/g, ""));
  const buckets: Record<string, string[]> = { head: [] };
  let cur = "head";
  for (const l of lines) {
    const bare = l.trim().replace(/[:\-_|]+$/g, "").replace(/&/g, "and").replace(/\s+/g, " ").toLowerCase().trim();
    const inline = l.match(/^\s*(languages?|(?:key |technical )?skills)\s*:\s*(.+)$/i);
    const hit = bare.length <= 45 ? SECTIONS.find(([, re]) => re.test(bare)) : undefined;
    if (hit) {
      cur = hit[0];
      buckets[cur] ??= [];
    } else if (inline) {
      (buckets[/lang/i.test(inline[1]) ? "languages" : "skills"] ??= []).push(inline[2]);
    } else (buckets[cur] ??= []).push(l);
  }
  const body = (k: string) => (buckets[k] ?? []).map((l) => l.trim()).filter(Boolean);

  // Header: phone, city label, headline
  const head = body("head").slice(0, 12);
  const phone = head.join(" ").match(/(?:\+|00)?\d[\d\s().-]{7,17}\d/)?.[0]?.trim() ?? "";
  const city = head.join("\n").match(/(?:address|location|city)\s*:\s*([^\n|]+)/i)?.[1]?.split(",").slice(-2)[0]?.trim() ?? "";
  const headline = head.slice(1, 4).find((l) => l.length > 3 && l.length < 80 && !/[@\d]|https?:|curriculum|resume|address|phone|email/i.test(l)) ?? "";

  // Skills: section items plus vocabulary skills mentioned anywhere
  const listed = body("skills").flatMap((l) => l.replace(BULLET, "").replace(/^[A-Za-z /]+:\s*/, "").split(/[,;|•●▪·]|\s{3,}/)).map((s) => s.trim().replace(/\.$/, "")).filter((s) => s.length > 1 && s.length <= 45 && s.split(" ").length <= 5);
  const skills = new Map<string, string>();
  for (const s of [...listed, ...findSkills(raw, true)]) {
    const n = normaliseSkill(s);
    if (n.key && !skills.has(n.key)) skills.set(n.key, n.name);
  }

  // Experience: each date range starts an entry
  const exp: ParsedCv["experiences"] = [];
  const el = body("experience");
  const isMeta = (l?: string) => !!l && !BULLET.test(l) && l.length < 110 && !/[.;]$/.test(l);
  const starts = el.map((l, i) => (RANGE.test(l) ? i : -1)).filter((i) => i >= 0);
  const consumed = new Set<number>();
  starts.forEach((i, n) => {
    const m = el[i].match(RANGE)!;
    const rest = el[i].replace(RANGE, "").replace(/[()|,\s–—-]+$/g, "").replace(/^[()|,\s–—-]+/g, "").trim();
    const prev = starts[n - 1] ?? -1;
    const header: string[] = [];
    const next = starts[n + 1] ?? el.length;
    if (rest) {
      header.push(rest);
      if (isMeta(el[i - 1]) && i - 1 > prev && !consumed.has(i - 1)) { header.unshift(el[i - 1]); consumed.add(i - 1); }
      else if (isMeta(el[i + 1]) && i + 1 < next && !splitTitle(rest).company) { header.push(el[i + 1]); consumed.add(i + 1); }
    } else {
      for (const k of [i - 2, i - 1]) if (k > prev && isMeta(el[k]) && !consumed.has(k)) { header.push(el[k]); consumed.add(k); }
      if (header.length < 2 && !splitTitle(header[0] ?? "").company && isMeta(el[i + 1]) && i + 1 < next) { header.push(el[i + 1]); consumed.add(i + 1); }
    }
    consumed.add(i);
    let { title, company } = splitTitle(header[0] ?? "");
    let location = "";
    if (header[1]) {
      if (!company) [company, location] = splitPlace(header[1]);
      else location = header[1];
    }
    if (looksLikeOrg(title) && company && !looksLikeOrg(company)) [title, company] = [company, title];
    exp.push({ title, company, location, start: toMonth(m[1]), end: /\d{4}/.test(m[2]) ? toMonth(m[2], true) : "", current: !/\d{4}/.test(m[2]), description: "" });
  });
  exp.forEach((e, n) => {
    const out: string[] = [];
    for (let k = starts[n] + 1; k < (starts[n + 1] ?? el.length); k++) {
      if (consumed.has(k)) continue;
      if (BULLET.test(el[k]) || !out.length) out.push(el[k].replace(BULLET, ""));
      else out[out.length - 1] += ` ${el[k]}`; // wrapped line
    }
    e.description = out.join("\n").slice(0, 3000);
  });

  // Education: a line naming a qualification or institution
  const INST = /\b(university|college|institute|polytechnic|academy|school|unilib|cuttington)\b/i;
  const education: ParsedCv["education"] = [];
  for (const l of body("education")) {
    const line = l.replace(BULLET, "");
    const level = educationLevelOf(line);
    const years = [...line.matchAll(/(?:19|20)\d{2}/g)].map((m) => +m[0]);
    const text = line.replace(RANGE, "").replace(/\(?\b(?:19|20)\d{2}\b\)?/g, "").replace(/[\s,|–—-]+$/g, "").trim();
    const parts = text.split(/\s*[,|–—]\s*|\s+-\s+|\s+at\s+/).filter(Boolean);
    const inst = parts.find((p) => INST.test(p) && !/^(b|m|ph|bachelor|master|diploma)/i.test(p)) ?? "";
    const degree = parts.find((p) => p !== inst && educationLevelOf(p) !== "NONE") ?? "";
    const last = education.at(-1);
    if (last && ((inst && !last.institution && !degree) || (degree && !last.degree && !inst) || (!inst && !degree && years.length && !last.endYear))) {
      if (inst) last.institution = inst;
      if (degree) Object.assign(last, { degree, level });
      if (years.length) Object.assign(last, { startYear: years.length > 1 ? years[0] : last.startYear, endYear: years.at(-1) });
    } else if (inst || degree) {
      education.push({ institution: inst, degree, field: degree.match(/\b(?:in|of)\s+(?!science\b|arts\b)(.+)$/i)?.[1] ?? "", level, startYear: years.length > 1 ? years[0] : null, endYear: years.at(-1) ?? null });
    }
  }

  const certifications = body("certifications").map((l) => l.replace(BULLET, "")).filter((l) => l.length > 3 && l.length < 140).map((l) => {
    const [name, issuer = ""] = l.replace(/\(?\b(?:19|20)\d{2}\b\)?/g, "").split(/\s*[,|–—]\s*|\s+-\s+/).map((x) => x.trim()).filter(Boolean);
    return { name: name ?? "", issuer, year: +(l.match(/(?:19|20)\d{2}/)?.[0] ?? 0) || null };
  }).filter((c) => c.name);

  const langText = body("languages").join(" , ");
  const languages = LANGS.filter((n) => new RegExp(`\\b${n}\\b`, "i").test(langText)).map((name) => ({
    name, level: langText.match(new RegExp(`\\b${name}\\b\\s*[:(–-]*\\s*(native|fluent|proficient|advanced|intermediate|conversational|basic|beginner|excellent|good)`, "i"))?.[1]?.toLowerCase() ?? "",
  }));

  return { headline, summary: body("summary").join(" ").slice(0, 1500), phone, city, skills: [...skills.values()].slice(0, 60), experiences: exp.filter((e) => e.title || e.company), education, certifications, languages };
}

const looksLikeOrg = (s: string) => /\b(ltd|limited|inc|plc|bank|ministry|university|hospital|ngo|foundation|company|group|school|international|agency|services|solutions|organi[sz]ation)\b/i.test(s);
function splitTitle(s: string) {
  const m = s.match(/^(.+?)(?:\s+at\s+|\s*[|–—]\s*|\s+-\s+|,\s+)(.+)$/);
  return m ? { title: m[1].trim(), company: m[2].trim() } : { title: s.trim(), company: "" };
}
function splitPlace(s: string): [string, string] {
  const [a, ...b] = s.split(/\s*[,|–—]\s*/);
  return [a.trim(), b.join(", ").trim()];
}

// ───────────── Grounding: drop anything the document does not say ─────────────

const flat = (s: string) => ` ${skillKey(s)} `;

/**
 * Removes AI output that cannot be found in the source text, so a model can
 * never add a qualification, employer, certificate or skill to a profile.
 */
export function groundCv(cv: ParsedCv, source: string): { cv: ParsedCv; removed: string[] } {
  const hay = flat(source);
  const mentioned = new Set(findSkills(source).map(skillKey));
  const removed: string[] = [];
  const says = (s: string) => !!s.trim() && hay.includes(flat(s));
  const mostly = (s: string) => {
    const w = flat(s).trim().split(" ").filter((x) => x.length > 2);
    return w.length > 0 && w.filter((x) => hay.includes(` ${x} `)).length / w.length >= 0.8;
  };
  const keep = (label: string, ok: boolean) => (ok || removed.push(label), ok);
  const year = (y: number | null) => (y && source.includes(String(y)) ? y : null);
  const month = (m: string) => (/^\d{4}(-\d{2})?$/.test(m) && source.includes(m.slice(0, 4)) ? (m.length === 4 ? `${m}-01` : m) : "");
  return {
    removed,
    cv: {
      headline: mostly(cv.headline) ? cv.headline : "",
      summary: cv.summary,
      phone: source.replace(/\D/g, "").includes(cv.phone.replace(/\D/g, "")) ? cv.phone : "",
      city: says(cv.city) ? cv.city : "",
      skills: cv.skills.filter((s) => keep(`Skill: ${s}`, says(s) || mentioned.has(normaliseSkill(s).key))),
      experiences: cv.experiences
        .filter((e) => keep(`Role: ${e.title} ${e.company}`.trim(), (!e.title || mostly(e.title)) && (!e.company || mostly(e.company)) && !!(e.title || e.company)))
        .map((e) => ({ ...e, location: mostly(e.location) ? e.location : "", description: mostly(e.description) ? e.description : "", start: month(e.start), end: month(e.end) })),
      education: cv.education
        .filter((e) => keep(`Education: ${e.degree} ${e.institution}`.trim(), (!e.degree || mostly(e.degree)) && (!e.institution || mostly(e.institution)) && !!(e.degree || e.institution)))
        .map((e) => ({ ...e, field: mostly(e.field) ? e.field : "", startYear: year(e.startYear), endYear: year(e.endYear), level: educationLevelOf(e.degree) === "NONE" ? educationLevelOf(e.institution) : educationLevelOf(e.degree) })),
      certifications: cv.certifications.filter((c) => keep(`Certification: ${c.name}`, mostly(c.name))).map((c) => ({ ...c, issuer: mostly(c.issuer) ? c.issuer : "", year: year(c.year) })),
      languages: cv.languages.filter((l) => keep(`Language: ${l.name}`, says(l.name))),
    },
  };
}

// ───────────── Review: gaps and improvements a rule can prove ─────────────

const VERBS = /^(led|managed|developed|designed|built|created|implemented|coordinated|supervised|trained|prepared|analy[sz]ed|improved|increased|reduced|organi[sz]ed|delivered|launched|maintained|monitored|negotiated|produced|established|conducted|provided|supported|handled|processed|achieved|taught|facilitated|administered|oversaw|planned|wrote|sold|installed|repaired|reconciled)\b/i;

export function reviewCv(cv: ParsedCv, source: string): { issues: string[]; suggestions: string[] } {
  const issues: string[] = [], suggestions: string[] = [];
  if (!/[\w.+-]+@[\w-]+\.[\w.]+/.test(source)) issues.push("No email address was found.");
  if (!cv.phone) issues.push("No phone number was found.");
  if (!cv.experiences.length) issues.push("No dated work history was recognised. Add roles with start and end dates.");
  if (!cv.education.length) issues.push("No education section was recognised.");
  if (!cv.skills.length) issues.push("No skills were recognised.");
  if (!cv.languages.length) issues.push("No languages are listed.");
  for (const e of cv.experiences) {
    const name = e.title || e.company;
    if (!e.start) issues.push(`Start date is missing for ${name}.`);
    if (!e.company) issues.push(`Employer name is unclear for ${name}.`);
    if (!e.description) suggestions.push(`Describe what you did as ${name} in three to five bullet points.`);
    else {
      const b = e.description.split("\n");
      if (!/\d/.test(e.description)) suggestions.push(`Add real numbers to ${name}, such as people served, money handled or time saved.`);
      if (b.filter((x) => VERBS.test(x)).length < b.length / 2) suggestions.push(`Start bullets for ${name} with an action verb such as "managed", "trained" or "prepared".`);
    }
  }
  const dated = cv.experiences.filter((e) => e.start).sort((a, b) => a.start.localeCompare(b.start));
  for (let i = 1; i < dated.length; i++) {
    const p = dated[i - 1];
    if (!p.current && p.end && monthsBetween(p.end, dated[i].start) > 8) issues.push(`There is a gap between ${p.title || p.company} and ${dated[i].title || dated[i].company}. A short explanation helps.`);
  }
  if (!cv.summary) suggestions.push("Open with a two or three sentence professional summary.");
  const words = source.split(/\s+/).length;
  if (words > 1300) suggestions.push("The CV is long. Aim for two pages and keep the most relevant roles.");
  if (words < 150) suggestions.push("The CV is very short. Add detail about duties and results.");
  if (/\b(date of birth|marital status|religion|tribe|state of origin)\b/i.test(source)) suggestions.push("Remove date of birth, marital status, religion and similar details. Employers do not need them to assess your application.");
  return { issues, suggestions };
}
const monthsBetween = (a: string, b: string) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5) - +a.slice(5));
