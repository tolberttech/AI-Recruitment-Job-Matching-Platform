import "dotenv/config";
import type { Limits } from "../src/domain/billing";
import { auth } from "../src/server/auth";
import { db } from "../src/server/db";

// Reference data only. Safe to run on every deploy: it never overwrites administrator changes.
const COUNTRIES: [string, string, string, string, string[]?][] = [
  ["LR", "Liberia", "LRD", "Africa/Monrovia"], ["SL", "Sierra Leone", "SLE", "Africa/Freetown"], ["GH", "Ghana", "GHS", "Africa/Accra", ["paystack", "flutterwave"]], ["NG", "Nigeria", "NGN", "Africa/Lagos", ["paystack", "flutterwave"]], ["GM", "The Gambia", "GMD", "Africa/Banjul"],
  ["SN", "Senegal", "XOF", "Africa/Dakar"], ["CI", "Côte d'Ivoire", "XOF", "Africa/Abidjan"], ["GN", "Guinea", "GNF", "Africa/Conakry"], ["KE", "Kenya", "KES", "Africa/Nairobi", ["paystack", "flutterwave"]], ["UG", "Uganda", "UGX", "Africa/Kampala", ["flutterwave"]],
  ["TZ", "Tanzania", "TZS", "Africa/Dar_es_Salaam", ["flutterwave"]], ["RW", "Rwanda", "RWF", "Africa/Kigali", ["flutterwave"]], ["ZA", "South Africa", "ZAR", "Africa/Johannesburg", ["paystack", "flutterwave"]], ["ZM", "Zambia", "ZMW", "Africa/Lusaka", ["flutterwave"]], ["CM", "Cameroon", "XAF", "Africa/Douala", ["flutterwave"]], ["ET", "Ethiopia", "ETB", "Africa/Addis_Ababa"],
];
const CATEGORIES = ["Accounting and Finance", "Administration", "Agriculture and Environment", "Communications and Marketing", "Customer Service", "Data and Research", "Design and Creative", "Driving and Transport", "Education and Training", "Engineering and Construction", "Health and Medical", "Hospitality and Food", "Human Resources", "Information Technology", "Legal and Compliance", "Logistics and Procurement", "Monitoring and Evaluation", "Programme and Project Management", "Sales and Business Development", "Security", "Skilled Trades", "Other"];

const L = (l: Partial<Limits>) => l;
const PLANS = [
  { code: "seeker-free", audience: "CANDIDATE", name: "Free", tagline: "Everything you need to apply for jobs", monthlyUsd: 0, yearlyUsd: 0, limits: L({}), features: ["Create your profile", "Upload your CV", "Search and apply for jobs", "Match scores with reasons", "Track your applications"] },
  { code: "seeker-premium", audience: "CANDIDATE", name: "Premium", tagline: "Career tools that work on your behalf", monthlyUsd: 500, yearlyUsd: 5000, limits: L({ aiCredits: 150, advancedMatching: true, premiumAlerts: true }), features: ["Everything in Free", "Advanced AI CV analysis", "CV wording improvements", "Cover letter drafts", "Interview preparation", "Full match breakdown", "Skills to learn next", "Job alerts with match scores"] },
  { code: "employer-starter", audience: "EMPLOYER", name: "Starter", tagline: "For a small team filling a few roles", monthlyUsd: 2900, yearlyUsd: 29000, limits: L({ activeJobs: 3, seats: 2, departments: 1, aiCredits: 30 }), features: ["3 active job postings", "2 team members", "Application management", "Candidate match scores", "AI job description drafts", "Basic recruitment analytics"] },
  { code: "employer-pro", audience: "EMPLOYER", name: "Professional", tagline: "For teams that hire every month", monthlyUsd: 7900, yearlyUsd: 79000, limits: L({ activeJobs: 15, seats: 5, departments: 5, aiCredits: 300, candidateSearch: true, interviews: true, aiScreening: true, advancedMatching: true, advancedAnalytics: true, customStages: true }), features: ["15 active job postings", "5 team members", "Candidate search and recommendations", "Interview scheduling and scorecards", "AI screening assistance", "Custom pipeline and match weights", "Advanced analytics and exports"] },
  { code: "employer-enterprise", audience: "EMPLOYER", name: "Enterprise", tagline: "For organisations hiring across departments", monthlyUsd: 19900, yearlyUsd: 199000, limits: L({ activeJobs: 200, seats: 50, departments: 50, aiCredits: 2000, candidateSearch: true, interviews: true, aiScreening: true, advancedMatching: true, advancedAnalytics: true, customStages: true, apiAccess: true, prioritySupport: true }), features: ["200 active job postings", "50 team members", "50 departments", "Everything in Professional", "API access for integrations", "Priority support"] },
  { code: "agency", audience: "AGENCY", name: "Recruitment Agency", tagline: "Priced on clients, volume and team size", monthlyUsd: 0, yearlyUsd: 0, customPriced: true, limits: L({ activeJobs: 50, seats: 10, departments: 5, clients: 20, aiCredits: 500, candidateSearch: true, interviews: true, aiScreening: true, advancedMatching: true, advancedAnalytics: true, customStages: true, prioritySupport: true }), features: ["Manage many employer clients", "Shared candidate database", "Placement and fee tracking", "Client reporting", "Everything in Professional"] },
] as const;

async function main() {
  await db.country.createMany({ skipDuplicates: true, data: COUNTRIES.map(([code, name, currency, timezone, gw = []]) => ({ code, name, currency, timezone, paymentProviders: ["stripe", ...gw, "mobile_money"] })) });
  await db.jobCategory.createMany({ skipDuplicates: true, data: CATEGORIES.map((name) => ({ name })) });
  await db.plan.createMany({ skipDuplicates: true, data: PLANS.map((p, position) => ({ ...p, features: [...p.features], position })) });
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
  if (email && password && !(await db.user.findUnique({ where: { email: email.toLowerCase() } }))) {
    const r = await auth.api.signUpEmail({ body: { email, password, name: "Administrator" } });
    await db.user.update({ where: { id: r.user.id }, data: { role: "ADMIN", emailVerified: true } });
    await db.session.deleteMany({ where: { userId: r.user.id } });
    console.log(`Created administrator ${email}`);
  }
  console.log("Reference data is ready.");
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
