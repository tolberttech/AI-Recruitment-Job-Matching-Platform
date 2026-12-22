import { category, country, defaultWeights, settings } from "@/app/actions/admin";
import { ActionButton, ActionForm, Check, Checks, Input, Submit } from "@/components/form";
import { PageHeader, Panel, Tag } from "@/components/kit";
import { FACTORS, type FactorKey } from "@/domain/matching";
import type { Country } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { requireAdmin } from "@/server/guard";
import { GATEWAYS } from "@/server/payments";
import { getDefaultWeights, getSettings } from "@/server/settings";

export const metadata = { title: "Settings" };
const CountryForm = ({ c }: { c?: Country }) => <ActionForm action={country} reset={!c} className="mt-3 grid gap-3 sm:grid-cols-2">{c ? <input type="hidden" name="code" value={c.code} /> : <Input label="Two-letter code" name="code" required minLength={2} maxLength={2} />}<Input label="Name" name="name" defaultValue={c?.name} required /><Input label="Currency code" name="currency" defaultValue={c?.currency} required minLength={3} maxLength={3} /><Input label="Time zone" name="timezone" defaultValue={c?.timezone} required placeholder="Africa/Accra" /><div className="sm:col-span-2"><Checks label="Payment methods confirmed to work here" name="paymentProviders" options={Object.fromEntries(GATEWAYS.map((g) => [g.id, g.label]))} selected={c?.paymentProviders} /></div><Check name="active" defaultChecked={c?.active ?? true} label="Available on the site" /><Submit size="sm" className="w-fit sm:col-span-2">Save country</Submit></ActionForm>;
export default async function Page() {
  await requireAdmin();
  const [s, w, countries, categories] = await Promise.all([getSettings(), getDefaultWeights(), db.country.findMany({ orderBy: { name: "asc" } }), db.jobCategory.findMany({ orderBy: { name: "asc" } })]);
  return (
    <><PageHeader title="Settings" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Platform"><ActionForm action={settings} className="grid gap-4"><Check name="reviewUnverifiedJobs" defaultChecked={s.reviewUnverifiedJobs} label="Review every job from unverified employers" /><Input label="Hold any job at this risk score or above" name="riskReviewThreshold" type="number" min={1} max={100} defaultValue={s.riskReviewThreshold} /><Input label="Days a job stays listed" name="jobDurationDays" type="number" min={1} max={365} defaultValue={s.jobDurationDays} /><Input label="Trial length for new employers, days" name="trialDays" type="number" min={0} max={90} defaultValue={s.trialDays} /><Input label="Delete closed applications after, days" name="retentionDays" type="number" min={30} max={3650} defaultValue={s.retentionDays} /><Input label="Public support email" name="supportEmail" type="email" defaultValue={s.supportEmail} optional /><Submit className="w-fit">Save settings</Submit></ActionForm></Panel>
        <Panel title="Default match weights" description="Used for every job without its own weights."><ActionForm action={defaultWeights} className="grid gap-2">{Object.entries(FACTORS).map(([k, l]) => <label key={k} className="flex items-center justify-between gap-3 text-sm">{l}<input name={k} type="number" min={0} max={100} defaultValue={w[k as FactorKey]} className="field h-8 w-20 text-right" /></label>)}<Submit className="mt-2 w-fit">Save weights</Submit></ActionForm></Panel>
        <Panel title="Countries" description="Turn on a payment method only after your provider account confirms it accepts payments from that country.">{countries.map((c) => <details key={c.code} className="border-t py-2 text-sm"><summary className="font-medium">{c.name} <span className="font-normal text-muted-foreground">{c.currency}{!c.active && " · hidden"}</span></summary><CountryForm c={c} /></details>)}<details className="border-t py-2 text-sm"><summary className="font-medium text-primary">Add a country</summary><CountryForm /></details></Panel>
        <Panel title="Job categories" className="h-fit"><ul className="mb-4 divide-y text-sm">{categories.map((c) => <li key={c.id} className="flex items-center justify-between gap-2 py-1.5"><span>{c.name} {!c.active && <Tag>Hidden</Tag>}</span><ActionButton action={category} values={{ id: c.id }} variant="ghost" size="xs">{c.active ? "Hide" : "Show"}</ActionButton></li>)}</ul><ActionForm action={category} reset className="flex items-end gap-2"><Input wrap="flex-1" label="New category" name="name" required /><Submit variant="outline" className="h-10">Add</Submit></ActionForm></Panel>
      </div></>
  );
}
