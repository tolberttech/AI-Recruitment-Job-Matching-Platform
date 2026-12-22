/**
 * Skill vocabulary. `aliases` map onto one canonical name so "MS Excel" and
 * "Microsoft Excel" match; `implies` lists skills that count as related
 * (partial) evidence. Skills outside the vocabulary still match by exact name.
 */
type Entry = [name: string, aliases?: string[], implies?: string[]];

const ENTRIES: Entry[] = [
  // Software and data
  ["JavaScript", ["js", "ecmascript"]], ["TypeScript", ["ts"], ["JavaScript"]], ["React", ["react.js", "reactjs"], ["JavaScript"]],
  ["Next.js", ["nextjs"], ["React", "JavaScript"]], ["Vue.js", ["vue", "vuejs"], ["JavaScript"]], ["Angular", ["angularjs"], ["JavaScript"]],
  ["Node.js", ["node", "nodejs"], ["JavaScript"]], ["Python"], ["Django", [], ["Python"]], ["Flask", [], ["Python"]], ["Java"], ["Spring Boot", ["spring"], ["Java"]],
  ["Kotlin"], ["Swift"], ["Flutter"], ["React Native", [], ["React"]], ["PHP"], ["Laravel", [], ["PHP"]], ["C#", ["c sharp", ".net", "dotnet"]], ["C++", ["cpp"]],
  ["Ruby on Rails", ["rails"]], ["HTML", ["html5"]], ["CSS", ["css3"]], ["Tailwind CSS", ["tailwind"], ["CSS"]], ["SQL"], ["PostgreSQL", ["postgres"], ["SQL"]],
  ["MySQL", [], ["SQL"]], ["MongoDB", ["mongo"]], ["Docker"], ["Kubernetes", ["k8s"], ["Docker"]], ["AWS", ["amazon web services"]], ["Microsoft Azure", ["azure"]],
  ["Google Cloud", ["gcp"]], ["Git", ["github", "gitlab"]], ["REST APIs", ["rest api", "restful api", "restful apis"]], ["GraphQL"], ["Linux"], ["Cybersecurity", ["cyber security", "information security"]],
  ["Networking", ["computer networking", "network administration"]], ["Data Analysis", ["data analytics", "data analyst"]], ["Machine Learning"], ["Power BI", ["powerbi"], ["Data Visualization"]],
  ["Tableau", [], ["Data Visualization"]], ["Data Visualization", ["data visualisation"]], ["SPSS", [], ["Data Analysis"]], ["Stata", [], ["Data Analysis"]], ["UI/UX Design", ["ui/ux", "ux design", "ui design"]], ["Figma", [], ["UI/UX Design"]],
  ["IT Support", ["technical support", "help desk", "helpdesk"]], ["Software Testing", ["quality assurance testing", "qa testing"]], ["GIS", ["arcgis", "qgis"]],
  // Office
  ["Microsoft Excel", ["excel", "ms excel", "advanced excel"]], ["Microsoft Office", ["ms office", "office suite", "microsoft office suite"]], ["Microsoft Word", ["ms word"], ["Microsoft Office"]],
  ["PowerPoint", ["microsoft powerpoint", "ms powerpoint"], ["Microsoft Office"]], ["Google Workspace", ["g suite", "google suite"]], ["Data Entry"], ["Record Keeping", ["records management", "record-keeping"]],
  ["Office Administration", ["administrative support", "office management"]], ["Scheduling", ["calendar management"]], ["Report Writing", ["reporting writing"]],
  // Finance
  ["Accounting", ["accountancy"], ["Bookkeeping"]], ["Bookkeeping", ["book keeping", "book-keeping"]], ["Financial Reporting"], ["Financial Analysis", ["financial modelling", "financial modeling"]],
  ["Budgeting", ["budget management", "budget preparation"]], ["Auditing", ["internal audit", "external audit", "audit"]], ["Taxation", ["tax compliance", "tax preparation"]], ["Payroll", ["payroll management", "payroll processing"]],
  ["QuickBooks", ["quick books"], ["Bookkeeping"]], ["Sage", ["sage 50", "sage accounting"], ["Bookkeeping"]], ["SAP"], ["IFRS", [], ["Financial Reporting"]], ["Bank Reconciliation", ["reconciliation"], ["Bookkeeping"]],
  ["Credit Analysis"], ["Microfinance"], ["Cash Handling", ["cash management"]], ["Risk Management", ["risk assessment"]],
  // Development sector
  ["Monitoring and Evaluation", ["m&e", "monitoring & evaluation", "meal", "monitoring, evaluation and learning"]], ["Grant Writing", ["proposal writing", "proposal development"]], ["Grant Management", ["grants management"]],
  ["Donor Reporting", ["donor relations"]], ["Community Mobilization", ["community mobilisation", "community engagement", "community outreach"]], ["Programme Management", ["program management", "program coordination", "programme coordination"], ["Project Management"]],
  ["KoboToolbox", ["kobo", "kobo toolbox", "kobocollect"], ["Data Collection"]], ["Data Collection", ["field data collection", "survey data collection"]], ["Safeguarding", ["child protection", "gbv prevention"]], ["WASH", ["water, sanitation and hygiene", "water sanitation and hygiene"]],
  ["Humanitarian Response", ["emergency response"]], ["Capacity Building"], ["Advocacy"], ["Gender Mainstreaming"], ["Stakeholder Engagement", ["stakeholder management"]], ["Research", ["qualitative research", "quantitative research"]],
  // Management, HR, sales
  ["Project Management"], ["Agile", ["scrum"]], ["Operations Management"], ["Leadership", ["team leadership"]], ["Team Management", ["staff supervision", "people management"], ["Leadership"]], ["Human Resources", ["hr", "hr management", "human resource management"]],
  ["Recruitment", ["talent acquisition"], ["Human Resources"]], ["Training", ["staff training", "training delivery"]], ["Performance Management"], ["Labour Law", ["labor law", "employment law"]], ["Procurement", ["purchasing"]],
  ["Supply Chain Management", ["supply chain"]], ["Logistics", ["logistics management"]], ["Inventory Management", ["stock management", "inventory control"]], ["Warehouse Management", ["warehousing"], ["Inventory Management"]], ["Fleet Management"],
  ["Sales", ["direct sales", "field sales"]], ["Business Development", [], ["Sales"]], ["Account Management", ["key account management"], ["Sales"]], ["Customer Service", ["customer care", "customer support"]], ["CRM", ["salesforce", "hubspot"]], ["Negotiation"],
  ["Marketing"], ["Digital Marketing", [], ["Marketing"]], ["Social Media Management", ["social media marketing"], ["Digital Marketing"]], ["SEO", ["search engine optimization"], ["Digital Marketing"]], ["Content Writing", ["copywriting", "content creation"]],
  ["Graphic Design", ["photoshop", "adobe photoshop", "illustrator", "canva"]], ["Video Editing", ["premiere pro"]], ["Photography"], ["Journalism"], ["Public Relations"], ["Event Planning", ["event management"]], ["Communications", ["corporate communications"]], ["Public Speaking"], ["Translation", ["interpretation"]],
  // Health
  ["Nursing", ["registered nurse"], ["Patient Care"]], ["Midwifery", ["midwife"], ["Patient Care"]], ["Patient Care"], ["Public Health"], ["Pharmacy", ["dispensing"]], ["Laboratory Testing", ["medical laboratory", "phlebotomy"]], ["First Aid", ["cpr"]], ["Health Education", ["health promotion"], ["Public Health"]],
  ["Epidemiology", ["disease surveillance"], ["Public Health"]], ["Infection Prevention and Control", ["ipc", "infection control"]], ["Nutrition"], ["Counselling", ["counseling", "psychosocial support"]], ["DHIS2"],
  // Education
  ["Teaching", ["classroom teaching"]], ["Curriculum Development", ["curriculum design"]], ["Lesson Planning", [], ["Teaching"]], ["Classroom Management", [], ["Teaching"]], ["Early Childhood Education", [], ["Teaching"]],
  // Agriculture, energy, trades
  ["Agronomy", ["crop production", "crop management"]], ["Agribusiness"], ["Agricultural Extension", ["extension services"]], ["Livestock Management", ["animal husbandry", "poultry farming"]], ["Irrigation"], ["Food Safety", ["haccp"]],
  ["Solar Installation", ["solar pv", "solar energy"]], ["Electrical Installation", ["electrical wiring", "electrical maintenance"]], ["Plumbing"], ["Welding"], ["Carpentry"], ["Masonry"], ["HVAC", ["refrigeration"]], ["Auto Mechanics", ["vehicle maintenance", "auto repair"]], ["Generator Maintenance"],
  ["Civil Engineering", ["structural engineering"]], ["AutoCAD", ["auto cad"]], ["Quantity Surveying", ["bill of quantities"]], ["Construction Management", ["site supervision", "construction supervision"]], ["Land Surveying", ["surveying"]], ["Occupational Health and Safety", ["osha", "health and safety", "hse", "workplace safety"]], ["Quality Control", ["quality assurance"]],
  ["Driving", ["defensive driving"]], ["Security Management", ["security operations", "guarding"]], ["Mining Operations", ["mine operations"]],
  // Hospitality
  ["Cooking", ["culinary arts", "food preparation"]], ["Hotel Management", ["hospitality management"]], ["Housekeeping"], ["Front Desk", ["receptionist", "front office"]], ["Food and Beverage Service", ["waiting tables", "bartending"]], ["Tourism", ["tour guiding"]],
];

export const skillKey = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9+#.]+/g, " ").replace(/\.(?=\s|$)/g, "").trim();

const canonical = new Map<string, string>();
const implied = new Map<string, Set<string>>();
for (const [name, aliases = [], implies = []] of ENTRIES) {
  for (const n of [name, ...aliases]) canonical.set(skillKey(n), name);
  implied.set(skillKey(name), new Set(implies.map(skillKey)));
}

export const SKILL_NAMES = ENTRIES.map((e) => e[0]).sort();

/** Canonical display name and matching key for any skill a user types. */
export function normaliseSkill(input: string): { name: string; key: string } {
  const k = skillKey(input);
  const name = canonical.get(k) ?? input.trim().replace(/\s+/g, " ");
  return { name, key: skillKey(name) };
}

/** True when having `have` is partial evidence for `want` (either direction of the vocabulary). */
export const isRelatedSkill = (have: string, want: string) => !!implied.get(have)?.has(want) || !!implied.get(want)?.has(have);

export const impliedSkills = (key: string) => [...(implied.get(key) ?? [])];

// Short or everyday words that need more context than a bare mention in prose.
const AMBIGUOUS = new Set(["node", "spring", "sage", "meal", "ts", "hr", "excel", "research", "training", "sales", "driving", "leadership", "communications", "audit", "rails", "purchasing", "interpretation", "cooking", "swift", "git", "agile", "wash", "guarding", "surveying", "reconciliation"]);
const CASED: Record<string, RegExp> = {
  excel: /\bExcel\b/, hr: /\bHR\b/, sage: /\bSage\b/, wash: /\bWASH\b/, swift: /\bSwift\b/, meal: /\bMEAL\b/, git: /\bGit\b/, node: /\bNode\b/, spring: /\bSpring\b(?!\s+\d)/, agile: /\bAgile\b/, ts: /\bTS\b/, rails: /\bRails\b/,
};

const patterns = [...canonical.entries()]
  .map(([k, name]) => ({ k, name, re: new RegExp(`(?:^|[^a-z0-9+#.])${k.replace(/[.+*?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")}(?=$|[^a-z0-9+#])`) }))
  .sort((a, b) => b.k.length - a.k.length);

/** Finds vocabulary skills literally mentioned in text. `strict` ignores everyday words in prose. */
export function findSkills(text: string, strict = false): string[] {
  const hay = ` ${skillKey(text)} `;
  const found = new Set<string>();
  for (const { k, name, re } of patterns) {
    if (!re.test(hay)) continue;
    if (strict && AMBIGUOUS.has(k) && !CASED[k]?.test(text)) continue;
    found.add(name);
  }
  return [...found];
}
