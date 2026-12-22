import "dotenv/config";
import type { ProfileInput } from "../src/server/candidates";
import { apply, moveStage } from "../src/server/applications";
import { auth } from "../src/server/auth";
import { entitlements } from "../src/server/billing";
import { saveProfile } from "../src/server/candidates";
import { db } from "../src/server/db";
import { saveJob, submitJob } from "../src/server/jobs";
import { onboard } from "../src/server/orgs";

// Optional sample accounts for a developer's own machine. Every name carries "(Demo)".
// Never part of a deployment: it refuses to run in production or against a remote database.
const url = new URL(process.env.DATABASE_URL!);
if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1"].includes(url.hostname)) { console.error("Demo data is only for a local development database."); process.exit(1); }
const PASSWORD = "Demo-pass-1234";

async function account(name: string, email: string, kind: "CANDIDATE" | "EMPLOYER" | "AGENCY", countryCode: string, orgName?: string) {
  await auth.api.signUpEmail({ body: { name: `${name} (Demo)`, email, password: PASSWORD } });
  const u = await db.user.findUniqueOrThrow({ where: { email } });
  await onboard(u, { kind, countryCode, orgName: orgName && `${orgName} (Demo)` });
  await db.session.deleteMany({ where: { userId: u.id } });
  return db.user.findUniqueOrThrow({ where: { id: u.id } });
}
const JOBS = [
  ["Finance Officer", "Accounting and Finance", "NGO and Development", "Monrovia", "ONSITE", "MID", "3", "BACHELOR", "QuickBooks, Financial Reporting, Budgeting", "Payroll, Donor Reporting", "900", "1200", "Keep accurate accounts for four field projects and give managers clear monthly figures.", "Prepare monthly donor reports\nReconcile bank accounts\nProcess payroll for 45 staff"],
  ["Monitoring and Evaluation Assistant", "Monitoring and Evaluation", "NGO and Development", "Gbarnga", "HYBRID", "JUNIOR", "1", "DIPLOMA", "Data Collection, Microsoft Excel", "KoboToolbox, Report Writing", "500", "650", "Collect and check programme data from partner clinics so that the team can act on it.", "Visit partner sites twice a month\nClean and check survey data\nWrite short field summaries"],
  ["Software Developer", "Information Technology", "Information Technology", "", "REMOTE", "MID", "2", "NONE", "JavaScript, PostgreSQL", "React, Node.js", "1500", "2200", "Build and look after the web tools that our field teams use every day, often on slow connections.", "Ship small, tested changes every week\nFix faults reported by field staff\nReview code with one other developer"],
  ["Logistics Coordinator", "Logistics and Procurement", "Logistics and Transport", "Buchanan", "ONSITE", "MID", "3", "DIPLOMA", "Logistics, Inventory Management", "Procurement, Driving", "", "", "Run the warehouse and vehicle schedule that keeps supplies moving between the port and three counties.", "Plan weekly deliveries\nKeep stock records\nSupervise two drivers"],
] as const;
const exp = (title: string, company: string, start: string, end: string, description: string) => ({ title, company, industry: "", location: "Monrovia", start, end, current: !end, description });
const PEOPLE: [string, Omit<ProfileInput, "summary" | "city" | "countryCode" | "projects">, boolean][] = [
  ["Mariama Kollie", { headline: "Finance officer with NGO experience", skills: ["QuickBooks", "Financial Reporting", "Budgeting", "Payroll", "Microsoft Excel"], experiences: [exp("Finance Officer", "Hope Relief", "2020-03", "", "Prepared monthly donor reports\nProcessed payroll for 42 staff"), exp("Accounts Assistant", "Bright Star Trading", "2017-01", "2020-02", "Recorded daily sales in Microsoft Excel")], education: [{ institution: "University of Liberia", degree: "BSc Accounting", field: "Accounting", level: "BACHELOR", startYear: 2012, endYear: 2016 }], certifications: [], languages: [{ name: "English", level: "fluent" }] }, true],
  ["Samuel Conteh", { headline: "Web developer", skills: ["JavaScript", "React", "Node.js", "PostgreSQL"], experiences: [exp("Junior Developer", "Freetown Digital", "2022-06", "", "Built React and Node.js tools for small businesses")], education: [], certifications: [], languages: [{ name: "English", level: "fluent" }] }, true],
  ["Fatou Jallow", { headline: "Accounts clerk", skills: ["Bookkeeping", "Microsoft Excel"], experiences: [exp("Accounts Clerk", "Banjul Traders", "2023-01", "", "Kept the cash book and filed invoices")], education: [{ institution: "Gambia Technical Training Institute", degree: "Diploma in Accounting", field: "Accounting", level: "DIPLOMA", startYear: 2020, endYear: 2022 }], certifications: [], languages: [{ name: "English", level: "fluent" }] }, false],
];

async function main() {
  if (await db.user.count({ where: { email: "employer@demo.test" } })) return console.log("Demo data is already here.");
  const u = await account("Esther Weah", "employer@demo.test", "EMPLOYER", "LR", "Harbour Aid");
  const org = (await db.orgMember.findFirstOrThrow({ where: { userId: u.id }, include: { org: true } })).org;
  await db.organization.update({ where: { id: org.id }, data: { verification: "VERIFIED", industry: "NGO and Development", city: "Monrovia", about: "A sample organisation used to explore the product on a developer's machine." } });
  const ctx = { user: u, org, ent: await entitlements({ orgId: org.id }) }, jobs = [];
  for (const [title, category, industry, city, workMode, level, minYears, educationLevel, requiredSkills, preferredSkills, salaryMin, salaryMax, description, responsibilities] of JOBS) {
    const j = await saveJob(ctx, { title, category, industry, city, workMode, level, minYears, educationLevel, requiredSkills, preferredSkills, salaryMin, salaryMax, description, responsibilities, showSalary: "on", isNgo: industry.startsWith("NGO") ? "on" : "off", employmentType: "FULL_TIME", countryCode: "LR", languages: "English" });
    jobs.push(await submitJob(ctx, j.id));
  }
  const stages = await db.pipelineStage.findMany({ where: { orgId: org.id } });
  for (const [i, [name, profile, searchable]] of PEOPLE.entries()) {
    const c = await account(name, `seeker${i + 1}@demo.test`, "CANDIDATE", "LR"), p = await db.candidateProfile.findUniqueOrThrow({ where: { userId: c.id } });
    await saveProfile(p.id, { ...profile, summary: "", city: "Monrovia", countryCode: "LR", projects: [] });
    await db.candidateProfile.update({ where: { id: p.id }, data: { published: true, visibility: searchable ? "SEARCHABLE" : "PRIVATE", employmentTypes: ["FULL_TIME"], workModes: ["ONSITE", "HYBRID", "REMOTE"] } });
    const a = await apply(c, p.id, { jobId: jobs[i === 1 ? 2 : 0].id, documentId: null, coverLetter: "", aiAssisted: false, reviewed: false, source: "search" });
    if (i === 0) await moveStage(u, org.id, a.id, stages.find((s) => s.kind === "SHORTLISTED")!.id);
  }
  await account("Ada Mensah", "agency@demo.test", "AGENCY", "GH", "Coastline Recruiters");
  console.log(`Demo accounts: employer@demo.test, agency@demo.test, seeker1@demo.test to seeker3@demo.test. Password for all: ${PASSWORD}`);
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
