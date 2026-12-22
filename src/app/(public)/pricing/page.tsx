import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/domain/billing";
import { db } from "@/server/db";
import { getSettings } from "@/server/settings";
import { cn } from "@/lib/utils";

export const metadata = { title: "Pricing" };
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: PageProps<"/pricing">) {
  const q = await searchParams, country = typeof q.country === "string" ? q.country : "", yearly = q.billing === "yearly";
  const [plans, countries, cfg] = await Promise.all([db.plan.findMany({ where: { active: true }, include: { prices: { where: { countryCode: country } } }, orderBy: { position: "asc" } }), db.country.findMany({ where: { active: true }, orderBy: { name: "asc" } }), getSettings()]);
  const price = (p: (typeof plans)[number]) => { const l = p.prices[0]; return formatMoney(l ? (yearly ? l.yearly : l.monthly) : yearly ? p.yearlyUsd : p.monthlyUsd, l?.currency ?? "USD"); };
  const groups = [["CANDIDATE", "Job seekers", "candidate"], ["EMPLOYER", "Employers", "employer"], ["AGENCY", "Recruitment agencies", "agency"]] as const;
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="text-4xl font-semibold">Pricing</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">Job seekers can always search and apply for free. {cfg.trialDays > 0 && `Employers start with a ${cfg.trialDays}-day trial.`} You pay for a month or a year at a time and nothing renews without you.</p>
      <form className="mt-5 flex flex-wrap items-end gap-3"><label className="grid gap-1 text-sm font-medium">Country<select name="country" defaultValue={country} className="field h-9 w-52 font-normal"><option value="">Price in USD</option>{countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label><label className="grid gap-1 text-sm font-medium">Billing<select name="billing" defaultValue={yearly ? "yearly" : "monthly"} className="field h-9 w-32 font-normal"><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label><Button variant="outline">Show prices</Button></form>
      {groups.map(([aud, title, as]) => { const list = plans.filter((p) => p.audience === aud); return (
        <section key={aud} className="mt-10"><h2 className="mb-3 text-2xl font-semibold">{title}</h2>
          <div className={cn("grid gap-4", list.length > 2 ? "lg:grid-cols-3" : "md:grid-cols-2")}>{list.map((p) => (
            <div key={p.code} className="flex flex-col rounded-lg border bg-card p-5"><h3 className="text-lg font-semibold">{p.name}</h3><p className="text-sm text-muted-foreground">{p.tagline}</p><p className="mt-4 font-display text-3xl font-semibold">{p.customPriced ? "Custom" : p.monthlyUsd === 0 ? "Free" : price(p)}{!p.customPriced && p.monthlyUsd > 0 && <span className="font-sans text-sm font-normal text-muted-foreground"> per {yearly ? "year" : "month"}</span>}</p><ul className="my-5 grid flex-1 content-start gap-2 text-sm">{p.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />{f}</li>)}</ul><Button asChild variant={p.monthlyUsd || p.customPriced ? "default" : "outline"}><Link href={`/register?as=${as}`}>{aud === "CANDIDATE" ? "Create a profile" : "Start a trial"}</Link></Button></div>))}</div>
        </section>); })}
    </div>
  );
}
