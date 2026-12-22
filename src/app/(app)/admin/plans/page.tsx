import { plan, planPrice } from "@/app/actions/admin";
import { ActionButton, ActionForm, Check, Input, Select, Submit, Textarea } from "@/components/form";
import { countryName, PageHeader, Panel, Tag } from "@/components/kit";
import { formatMoney, minorUnits } from "@/domain/billing";
import { db } from "@/server/db";
import { requireAdmin } from "@/server/guard";

export const metadata = { title: "Plans and pricing" };
export default async function Page() {
  await requireAdmin();
  const [plans, countries] = await Promise.all([db.plan.findMany({ include: { prices: true, _count: { select: { subs: true } } }, orderBy: { position: "asc" } }), db.country.findMany({ orderBy: { name: "asc" } })]);
  return (
    <><PageHeader title="Plans and pricing" description="Price changes apply to the next purchase. Periods already paid for keep their price; limit changes apply to everyone at once." />
      <div className="grid gap-4">{plans.map((p) => (
        <Panel key={p.code} title={p.name} description={`${{ CANDIDATE: "Job seekers", EMPLOYER: "Employers", AGENCY: "Agencies" }[p.audience]} · ${p.customPriced ? "custom price" : `${formatMoney(p.monthlyUsd, "USD")} a month, ${formatMoney(p.yearlyUsd, "USD")} a year`} · ${p._count.subs} subscription${p._count.subs === 1 ? "" : "s"}`} action={!p.active && <Tag>Hidden</Tag>}>
          <details><summary className="text-sm font-medium">Edit plan</summary><ActionForm action={plan} className="mt-4 grid gap-3 sm:grid-cols-2"><input type="hidden" name="code" value={p.code} /><Input label="Name" name="name" defaultValue={p.name} required /><Input label="Tagline" name="tagline" defaultValue={p.tagline} /><Input label="Monthly price, USD" name="monthlyUsd" type="number" step="0.01" min={0} defaultValue={p.monthlyUsd / 100} /><Input label="Yearly price, USD" name="yearlyUsd" type="number" step="0.01" min={0} defaultValue={p.yearlyUsd / 100} /><Textarea label="Features, one per line" name="features" rows={7} defaultValue={p.features.join("\n")} /><Textarea label="Limits" name="limits" rows={7} defaultValue={JSON.stringify(p.limits, null, 2)} hint="JSON. -1 means unlimited." className="font-mono text-xs" /><Check name="active" defaultChecked={p.active} label="Available to buy" /><Submit className="w-fit sm:col-span-2">Save plan</Submit></ActionForm></details>
          {!p.customPriced && p.monthlyUsd > 0 && <details className="mt-3"><summary className="text-sm font-medium">Local prices ({p.prices.length})</summary><ul className="my-3 divide-y text-sm">{p.prices.map((x) => <li key={x.id} className="flex items-center justify-between py-1.5"><span>{countryName(x.countryCode)}: {formatMoney(x.monthly, x.currency)} a month, {formatMoney(x.yearly, x.currency)} a year</span><ActionButton action={planPrice} values={{ remove: x.id }} variant="ghost">Remove</ActionButton></li>)}</ul><ActionForm action={planPrice} reset className="grid gap-3 sm:grid-cols-4 sm:items-end"><input type="hidden" name="planCode" value={p.code} /><Select label="Country" name="countryCode" options={Object.fromEntries(countries.map((c) => [c.code, c.name]))} /><Select label="Currency" name="currency" options={["USD", ...new Set(countries.map((c) => c.currency))]} /><Input label="Monthly" name="monthly" type="number" min={0} required /><Input label="Yearly" name="yearly" type="number" min={0} required /><p className="text-xs text-muted-foreground sm:col-span-3">Enter the smallest unit: 5000 means 50.00. Currencies with no smaller unit are entered whole: {countries.map((c) => c.currency).filter((c, i, a) => a.indexOf(c) === i && minorUnits(c) === 1).join(", ")}.</p><Submit variant="outline">Set price</Submit></ActionForm></details>}
        </Panel>))}</div></>
  );
}
