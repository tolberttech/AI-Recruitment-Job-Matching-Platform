import { describe, expect, it } from "vitest";
import { groundCv, parseCvLocally, reviewCv } from "@/domain/cv";
import { DEFAULT_WEIGHTS, scoreMatch, weightsSchema, yearsCovered, type MatchCandidate, type MatchJob } from "@/domain/matching";
import { findSkills, normaliseSkill } from "@/domain/skills";
import { EMBEDDING_DIM, localEmbedding } from "@/domain/text";
import { assessJobRisk, inclusiveLanguageIssues, jobFingerprint } from "@/domain/trust";
import { addPeriod, formatMoney, nextPeriod, within } from "@/domain/billing";
import { SAMPLE_CV } from "../fixtures";

const now = new Date("2026-01-01");
const candidate: MatchCandidate = {
  headline: "Finance Officer", summary: "", skills: ["QuickBooks", "MS Excel", "Financial Reporting"],
  experiences: [{ title: "Finance Officer", company: "Hope", industry: "NGO and Development", description: "Prepared donor reporting, payroll and budgets for projects", start: new Date("2020-01-01"), end: null }],
  education: [{ level: "BACHELOR", label: "BSc Accounting" }], certifications: ["Certified Public Accountant"], languages: ["English"],
  countryCode: "LR", city: "Monrovia", preferredCountries: ["LR"], preferredIndustries: [], employmentTypes: ["FULL_TIME"], workModes: ["ONSITE"], salaryMin: 800, salaryCurrency: "USD",
};
const job: MatchJob = {
  title: "Senior Finance Officer", responsibilities: "Prepare donor reporting packs, manage payroll, monitor project budgets", industry: "NGO and Development",
  requiredSkills: ["Microsoft Excel", "Financial Reporting"], preferredSkills: ["QuickBooks"], minYears: 3, educationLevel: "BACHELOR", certifications: [], languages: ["English"],
  countryCode: "LR", city: "Monrovia", workMode: "ONSITE", employmentType: "FULL_TIME", salaryMax: 1200, salaryCurrency: "USD",
};

describe("skills", () => {
  it("resolves aliases to one key", () => {
    expect(normaliseSkill("ms excel").key).toBe(normaliseSkill("Microsoft Excel").key);
    expect(normaliseSkill("M&E").name).toBe("Monitoring and Evaluation");
    expect(normaliseSkill("C++").key).not.toBe(normaliseSkill("C#").key);
  });
  it("ignores everyday words in strict mode", () => {
    expect(findSkills("I excel at making a meal in spring", true)).toEqual([]);
    expect(findSkills("Advanced user of Excel", true)).toContain("Microsoft Excel");
  });
});

describe("matching", () => {
  it("scores a well-suited candidate strongly, with evidence", () => {
    const r = scoreMatch(candidate, job, DEFAULT_WEIGHTS, now);
    expect(r.band).toBe("Strong");
    expect(r.missingSkills).toEqual([]);
    expect(r.relevantYears).toBeCloseTo(6, 0);
    expect(r.factors.find((f) => f.key === "skills")!.evidence.length).toBe(3);
  });
  it("lists missing requirements and lowers the score", () => {
    const r = scoreMatch({ ...candidate, skills: [], experiences: [], education: [] }, job, DEFAULT_WEIGHTS, now);
    expect(r.score).toBeLessThan(40);
    expect(r.missingRequirements.join()).toContain("Financial Reporting (required skill)");
  });
  it("leaves unspecified criteria out instead of penalising them", () => {
    const r = scoreMatch({ ...candidate, salaryMin: null }, { ...job, languages: [], certifications: [] }, DEFAULT_WEIGHTS, now);
    for (const k of ["salary", "languages", "certifications"]) expect(r.factors.find((f) => f.key === k)!.score).toBeNull();
    expect(r.confidence).toBeLessThan(1);
    expect(r.score).toBeGreaterThan(80);
  });
  it("honours configurable weights", () => {
    const zero = Object.fromEntries(Object.keys(DEFAULT_WEIGHTS).map((k) => [k, 0])) as typeof DEFAULT_WEIGHTS;
    const c = { ...candidate, education: [] };
    expect(scoreMatch(c, job, { ...zero, education: 100 }, now).score).toBe(0);
    expect(scoreMatch(c, job, { ...zero, languages: 100 }, now).score).toBe(100);
    expect(weightsSchema.safeParse(zero).success).toBe(false);
  });
  it("limits the score and says so when no required skill is shown", () => {
    const r = scoreMatch({ ...candidate, skills: ["Welding"], experiences: [] }, { ...job, minYears: 0 }, { ...DEFAULT_WEIGHTS, skills: 1, education: 100 }, now);
    expect(r.score).toBe(39);
    expect(r.reasons[0]).toContain("None of the required skills");
  });
  it("names every missing skill in plain text", () => {
    const r = scoreMatch({ ...candidate, skills: [] , experiences: [] }, { ...job, preferredSkills: ["Power BI"] }, DEFAULT_WEIGHTS, now);
    expect(r.factors[0].gaps).toContain("No evidence of Power BI (preferred)");
    expect(JSON.stringify(r)).not.toContain("[object");
  });
  it("cannot be influenced by personal characteristics", () => {
    const extra = { ...candidate, name: "X", gender: "F", age: 60, religion: "Y", nationality: "Z", photo: "p" };
    expect(scoreMatch(extra, job, DEFAULT_WEIGHTS, now)).toEqual(scoreMatch(candidate, job, DEFAULT_WEIGHTS, now));
  });
  it("counts overlapping jobs once", () => {
    const d = (s: string) => new Date(s);
    expect(yearsCovered([{ start: d("2020-01-01"), end: d("2022-01-01") }, { start: d("2021-01-01"), end: d("2023-01-01") }], now)).toBe(3);
  });
});

describe("CV parsing", () => {
  const cv = parseCvLocally(SAMPLE_CV);
  it("extracts work history", () => {
    expect(cv.experiences).toHaveLength(2);
    expect(cv.experiences[0]).toMatchObject({ title: "Finance Officer", company: "Hope Relief Foundation", location: "Monrovia", start: "2020-03", current: true });
    expect(cv.experiences[1]).toMatchObject({ title: "Accounts Assistant", company: "Bright Star Trading Ltd", start: "2017-01", end: "2020-02", current: false });
    expect(cv.experiences[0].description.split("\n")).toHaveLength(3);
  });
  it("extracts education, certifications, languages and skills", () => {
    expect(cv.education[0]).toMatchObject({ institution: "University of Liberia", level: "BACHELOR", startYear: 2012, endYear: 2016 });
    expect(cv.education[1]).toMatchObject({ level: "SECONDARY", endYear: 2011 });
    expect(cv.certifications[0]).toMatchObject({ name: "Certified Public Accountant", issuer: "LICPA", year: 2021 });
    expect(cv.languages).toEqual([{ name: "English", level: "fluent" }, { name: "Kpelle", level: "native" }]);
    expect(cv.skills).toEqual(expect.arrayContaining(["QuickBooks", "Microsoft Excel", "Payroll", "Donor Reporting"]));
    expect(cv.headline).toBe("Finance and Administration Officer");
    expect(cv.phone).toContain("+231");
  });
  it("removes anything the document does not say", () => {
    const fake = structuredClone(cv);
    fake.skills.push("Kubernetes");
    fake.education.push({ institution: "Harvard University", degree: "MBA", field: "", level: "MASTER", startYear: 2018, endYear: 2020 });
    fake.certifications.push({ name: "PMP Project Professional", issuer: "PMI", year: 2022 });
    fake.experiences.push({ title: "Chief Executive", company: "Globex", location: "", start: "2010-01", end: "2012-01", current: false, description: "" });
    fake.experiences[0].start = "1999-01";
    const g = groundCv(fake, SAMPLE_CV);
    expect(g.removed).toHaveLength(4);
    expect(g.cv.education).toHaveLength(2);
    expect(g.cv.experiences[0].start).toBe("");
  });
  it("keeps everything it extracted itself", () => expect(groundCv(cv, SAMPLE_CV).removed).toEqual([]));
  it("reports gaps without inventing content", () => {
    const r = reviewCv(parseCvLocally("Jane\nI like working"), "Jane\nI like working");
    expect(r.issues.join()).toMatch(/work history/);
    expect(reviewCv(cv, SAMPLE_CV).issues).toEqual([]);
  });
});

describe("trust", () => {
  const ctx = { verified: true, duplicates: 0, orgAgeDays: 90, jobsToday: 1 };
  const base = { salaryMax: null, salaryCurrency: "USD", level: "MID" };
  const good = "Finance officer to prepare donor reports, manage payroll, reconcile bank statements, supervise two assistants, review vouchers, support the annual audit, maintain asset registers, file tax returns and advise project managers on spending against approved budgets.";
  it("passes a normal job", () => expect(assessJobRisk({ ...base, text: good }, ctx).score).toBe(0));
  it("flags recruitment fees", () => {
    const r = assessJobRisk({ ...base, text: `${good} Applicants must pay a registration fee of $20 to our WhatsApp number.` }, ctx);
    expect(r.score).toBeGreaterThanOrEqual(80);
    expect(r.flags.map((f) => f.code)).toEqual(expect.arrayContaining(["fee", "personal-contact"]));
  });
  it("does not flag a no-fee notice", () => expect(assessJobRisk({ ...base, text: `${good} We never charge applicants any registration fee.` }, ctx).flags).toEqual([]));
  it("fingerprints ignore formatting", () => {
    const j = { title: "Driver", description: "Drive the project vehicle safely", countryCode: "LR", city: "Monrovia" };
    expect(jobFingerprint(j)).toBe(jobFingerprint({ ...j, description: "  Drive the PROJECT vehicle, safely!" }));
    expect(jobFingerprint(j)).not.toBe(jobFingerprint({ ...j, city: "Buchanan" }));
  });
  it("finds exclusionary wording", () => {
    expect(inclusiveLanguageIssues("Young, attractive female aged 20-30").length).toBeGreaterThanOrEqual(3);
    expect(inclusiveLanguageIssues("Lead our women empowerment programme. 25% travel.")).toEqual([]);
  });
});

describe("billing", () => {
  it("clamps month ends", () => expect(addPeriod(new Date("2026-01-31T00:00:00Z"), "MONTH").toISOString()).toBe("2026-02-28T00:00:00.000Z"));
  it("extends a renewal from the current end", () => {
    const r = nextPeriod({ now, interval: "MONTH", planCode: "pro", newMonthlyUsd: 7900, current: { planCode: "pro", end: new Date("2026-01-15"), monthlyUsd: 7900, trial: false } });
    expect(r.end.toISOString().slice(0, 10)).toBe("2026-02-15");
  });
  it("credits unused time on upgrade but not trial time", () => {
    const cur = { planCode: "starter", end: new Date("2026-01-16"), monthlyUsd: 2900, trial: false };
    expect(nextPeriod({ now, interval: "MONTH", planCode: "pro", newMonthlyUsd: 7900, current: cur }).creditDays).toBe(5);
    expect(nextPeriod({ now, interval: "MONTH", planCode: "pro", newMonthlyUsd: 7900, current: { ...cur, trial: true } }).creditDays).toBe(0);
  });
  it("treats -1 as unlimited", () => expect([within(-1, 999), within(3, 2), within(3, 3)]).toEqual([true, true, false]));
  it("formats currencies with and without minor units", () => expect([formatMoney(500, "USD"), formatMoney(5000, "XOF")]).toEqual(["USD 5", "XOF 5,000"]));
});

describe("local embedding", () => {
  const cos = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);
  it("ranks related text above unrelated text", () => {
    const q = localEmbedding("bookkeeping and excel for an NGO");
    expect(q).toHaveLength(EMBEDDING_DIM);
    expect(cos(q, localEmbedding("NGO accountant, book-keeping, Microsoft Excel"))).toBeGreaterThan(cos(q, localEmbedding("Truck driver for a mining site")) + 0.1);
  });
});
