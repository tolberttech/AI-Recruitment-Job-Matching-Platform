import type { JobValues } from "@/components/employer-forms";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import type { OrgCtx } from "./guard";

/** Everything the job editor needs, for a new or an existing job. */
export async function jobFormProps(c: OrgCtx, j?: Prisma.JobGetPayload<{ include: { skills: true } }>) {
  const [countries, categories, departments, clients] = await Promise.all([db.country.findMany({ where: { active: true }, orderBy: { name: "asc" } }), db.jobCategory.findMany({ where: { active: true }, orderBy: { name: "asc" } }), db.department.findMany({ where: { orgId: c.org.id }, orderBy: { name: "asc" } }), c.org.type === "AGENCY" ? db.agencyClient.findMany({ where: { orgId: c.org.id, active: true }, orderBy: { name: "asc" } }) : null]);
  const n = (x: number | null | undefined) => x?.toString() ?? "", map = (x: { id: string; name: string }[]) => Object.fromEntries(x.map((v) => [v.id, v.name]));
  const skills = (required: boolean) => j?.skills.filter((s) => s.required === required).map((s) => s.name).join(", ") ?? "";
  const initial: JobValues = {
    title: j?.title ?? "", description: j?.description ?? "", responsibilities: j?.responsibilities ?? "", qualifications: j?.qualifications ?? "", preferred: j?.preferred ?? "", instructions: j?.instructions ?? "", evaluationNotes: j?.evaluationNotes ?? "",
    category: j?.category ?? "", industry: j?.industry ?? c.org.industry, countryCode: j?.countryCode ?? c.org.countryCode, city: j?.city ?? c.org.city, workMode: j?.workMode ?? "ONSITE", employmentType: j?.employmentType ?? "FULL_TIME", level: j?.level ?? "MID", educationLevel: j?.educationLevel ?? "NONE", minYears: n(j?.minYears) || "0",
    salaryMin: n(j?.salaryMin), salaryMax: n(j?.salaryMax), salaryCurrency: j?.salaryCurrency ?? "USD", requiredSkills: skills(true), preferredSkills: skills(false), languages: j?.languages.join(", ") ?? "", certifications: j?.certifications.join(", ") ?? "",
    departmentId: j?.departmentId ?? "", clientId: j?.clientId ?? "", expiresAt: j?.expiresAt?.toISOString().slice(0, 10) ?? "", showSalary: j?.showSalary ?? true, isNgo: j?.isNgo ?? false,
  };
  return { initial, id: j?.id, live: j?.status === "PUBLISHED" || j?.status === "PENDING_REVIEW", countries: Object.fromEntries(countries.map((x) => [x.code, x.name])), currencies: ["USD", ...new Set(countries.map((x) => x.currency))], categories: categories.map((x) => x.name), departments: map(departments), clients: clients && map(clients) };
}
