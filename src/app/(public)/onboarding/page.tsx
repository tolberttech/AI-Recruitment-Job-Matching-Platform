import { redirect } from "next/navigation";
import { OnboardingForm } from "@/components/onboarding-form";
import { SignOut } from "@/components/shell";
import { db } from "@/server/db";
import { homeFor, requireUser } from "@/server/guard";
import { getSettings } from "@/server/settings";

export const metadata = { title: "Set up your account" };
export default async function Page({ searchParams }: PageProps<"/onboarding">) {
  const u = await requireUser(), { as } = await searchParams;
  if (u.role) redirect(homeFor(u));
  const [countries, cfg] = await Promise.all([db.country.findMany({ where: { active: true }, orderBy: { name: "asc" } }), getSettings()]);
  return <div className="mx-auto max-w-lg px-4 py-12"><h1 className="mb-1 text-3xl font-semibold">Welcome, {u.name}</h1><p className="mb-6 text-muted-foreground">How will you use AI Talent Africa?</p><OnboardingForm initial={as === "employer" ? "EMPLOYER" : as === "agency" ? "AGENCY" : "CANDIDATE"} countries={Object.fromEntries(countries.map((c) => [c.code, c.name]))} trialDays={cfg.trialDays} /><div className="mt-4 w-fit"><SignOut /></div></div>;
}
