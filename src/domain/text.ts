import { findSkills, impliedSkills, skillKey } from "./skills";

const STOP = new Set("a an and are as at be been by for from has have in into is it its of on or that the their this to was were will with we you your our they who which all any other including etc able ability must should can may within across under per new work working role job candidate team company organisation organization years year experience strong good excellent required requirements responsibilities duties".split(" "));

export function stem(w: string) {
  if (w.length <= 4) return w;
  return w.replace(/(isation|ization)$/, "ize").replace(/(ations?|ating|ated|ates?)$/, "at").replace(/(ments?|ing|ings|ers?|ies|ed|es|s|e|y)$/, "");
}

/** Lower-cased, stemmed content words. */
export function tokens(text: string): string[] {
  return (text.toLowerCase().normalize("NFKD").match(/[a-z][a-z0-9+#]{1,}/g) ?? []).filter((w) => !STOP.has(w)).map(stem);
}

export const EMBEDDING_DIM = 512;
export const LOCAL_EMBEDDING_MODEL = "local-lexical-v1";

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// Job titles people search for, tied to the skill they stand for. Used for search only.
const ROLES: [RegExp, string][] = [[/\b(accountant|finance officer|accounts)\b/i, "accounting"], [/\bnurses?\b/i, "nursing"], [/\bteachers?\b/i, "teaching"], [/\bdrivers?\b/i, "driving"], [/\b(developer|programmer|software engineer)s?\b/i, "javascript"], [/\brecruiters?\b/i, "recruitment"], [/\b(salesperson|sales (rep|agent|officer))/i, "sales"], [/\b(agronomist|farm manager)s?\b/i, "agronomy"], [/\belectricians?\b/i, "electrical installation"], [/\b(chef|cook)s?\b/i, "cooking"]];

/**
 * Dependency-free text vector: hashed words, word pairs and recognised skills.
 * It captures shared vocabulary (including skill synonyms), not deep meaning.
 * Configure EMBEDDING_PROVIDER=openai for true semantic vectors.
 */
export function localEmbedding(text: string): number[] {
  const counts = new Map<string, number>();
  const add = (k: string, w: number) => counts.set(k, (counts.get(k) ?? 0) + w);
  const t = tokens(text);
  t.forEach((w, i) => {
    add(w, 1);
    if (i) add(`${t[i - 1]}_${w}`, 0.6);
  });
  const skills = new Set(findSkills(text).map(skillKey));
  for (const [role, skill] of ROLES) if (role.test(text)) skills.add(skill);
  for (const s of skills) {
    add(`skill:${s}`, 2.5);
    for (const i of impliedSkills(s)) add(`skill:${i}`, 1.5);
  }
  const v = new Array<number>(EMBEDDING_DIM).fill(0);
  for (const [k, c] of counts) {
    const h = hash(k);
    v[h % EMBEDDING_DIM] += (h & 0x80000000 ? 1 : -1) * Math.sqrt(c);
  }
  const norm = Math.hypot(...v) || 1;
  return v.map((x) => +(x / norm).toFixed(6));
}

export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "item";
