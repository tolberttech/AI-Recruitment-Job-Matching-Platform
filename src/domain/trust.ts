import { tokens } from "./text";

export interface RiskFlag { code: string; label: string; points: number }

const RULES: [code: string, points: number, label: string, re: RegExp][] = [
  ["fee", 60, "Asks applicants to pay a fee", /\b(pay|send|deposit|transfer|remit)\b[^.\n]{0,60}\b(fee|money|deposit|usd|\$|amount|cash)|\b(registration|application|processing|training|visa|medical|interview|uniform|security)\s+(fee|deposit|payment|charge)s?\b/i],
  ["finance", 60, "Asks for bank, card or mobile money details", /\b(bank account (number|details)|account number|atm card|card number|cvv|\bpin\b|momo (number|pin)|mobile money (number|pin)|bvn)\b/i],
  ["identity", 25, "Asks for identity documents up front", /\b(send|submit|provide|email|whatsapp)\b[^.\n]{0,50}\b(passport|national id|nin|voter'?s? card|birth certificate)\b/i],
  ["personal-contact", 20, "Directs applicants to a personal messaging or email account", /\b(whats\s?app|telegram)\b|@(gmail|yahoo|hotmail|outlook)\./i],
  ["easy-money", 30, "Promises easy or guaranteed income", /\b(easy money|quick cash|get rich|guaranteed (income|job|employment|visa)|earn (up to )?\$?\d[\d,]*\s*(daily|per day|a day|weekly)|no experience needed.{0,40}\$)/i],
  ["pressure", 10, "Uses pressure language", /\b(urgent(ly)? (hiring|needed|recruit)|limited slots|hurry|act now|today only)\b/i],
  ["abroad", 15, "Offers travel or visa sponsorship, a common scam theme", /\b(free visa|visa sponsorship guaranteed|work abroad|travel to (canada|usa|uk|europe|dubai|qatar))\b/i],
];
// "We never charge a fee" is a safety notice, not a scam signal.
const NEGATED = /\b(never|not|no|don't|doesn't|without|free of)\b[^.\n]{0,60}\b(fee|fees|pay|payment|charge|money)\b/gi;

export function assessJobRisk(job: { text: string; salaryMax: number | null; salaryCurrency: string; level: string }, ctx: { verified: boolean; duplicates: number; orgAgeDays: number; jobsToday: number }): { score: number; flags: RiskFlag[] } {
  const text = job.text.replace(NEGATED, " ");
  const flags: RiskFlag[] = RULES.filter(([, , , re]) => re.test(text)).map(([code, points, label]) => ({ code, label, points }));
  if (job.salaryCurrency === "USD" && job.salaryMax && ["ENTRY", "JUNIOR"].includes(job.level) && job.salaryMax > 5000) flags.push({ code: "salary", label: "Salary is unusually high for the level", points: 25 });
  if (tokens(job.text).length < 25) flags.push({ code: "thin", label: "Very little detail about the job", points: 15 });
  if (ctx.duplicates > 0) flags.push({ code: "duplicate", label: `Same text as ${ctx.duplicates} other posting${ctx.duplicates > 1 ? "s" : ""}`, points: 35 });
  if (!ctx.verified) flags.push({ code: "unverified", label: "Employer is not verified yet", points: 10 });
  if (!ctx.verified && ctx.orgAgeDays < 2 && ctx.jobsToday >= 5) flags.push({ code: "burst", label: "New account posting many jobs", points: 25 });
  return { score: Math.min(100, flags.reduce((s, f) => s + f.points, 0)), flags };
}

/** Same words in the same place produce the same fingerprint, regardless of formatting. */
export function jobFingerprint(j: { title: string; description: string; countryCode: string; city: string }): string {
  const t = [...new Set(tokens(`${j.title} ${j.description}`))].sort().join(" ");
  let a = 5381, b = 52711;
  for (const ch of `${j.countryCode}|${j.city.toLowerCase()}|${t}`) {
    a = Math.imul(a, 33) ^ ch.charCodeAt(0);
    b = Math.imul(b, 31) + ch.charCodeAt(0);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

const BIAS: [RegExp, string][] = [
  [/\b(young|youthful|energetic young|recent graduates? only|digital native)\b/i, "Avoid age-related wording. Describe the experience level instead."],
  [/\b(between|aged?|not (more|older) than|maximum age|below)\s+(the ages? of )?\d{2}\b(?!\s*%)(\s*(and|to|-)\s*\d{2})?\s*(years)?( old| of age)?/i, "Remove age limits unless the law requires one."],
  [/\b(male|female|men|women|ladies|gentlemen|he must|she must|his duties|her duties)\b(?! (health|empowerment|rights|leadership|and girls))/i, "Avoid gendered requirements. Use \"candidate\" or \"they\"."],
  [/\b(salesman|chairman|foreman|waitress|manpower|handyman|cleaning lady)\b/i, "Use gender-neutral job titles, such as \"salesperson\"."],
  [/\b(single|unmarried|married|no children|not pregnant)\b/i, "Remove requirements about marital or family status."],
  [/\b(christian|muslim|born again|church member)s?\b/i, "Remove religious requirements unless legally justified."],
  [/\b(attractive|good.looking|presentable|physically fit|able.bodied)\b/i, "Describe the physical tasks of the job instead of a person's appearance or body."],
  [/\b(native (english )?speaker|indigenes?|tribe)\b/i, "Ask for the language level needed, not origin."],
  [/\b(ninja|rockstar|guru)\b/i, "Use plain job titles. Jargon discourages qualified applicants."],
];

export function inclusiveLanguageIssues(text: string): { match: string; advice: string }[] {
  return BIAS.flatMap(([re, advice]) => {
    const m = text.match(re);
    return m ? [{ match: m[0], advice }] : [];
  });
}
