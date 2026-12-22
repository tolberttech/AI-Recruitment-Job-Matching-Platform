import { changeRenewal, checkout } from "@/app/actions/account";
import { formatMoney, type Limits } from "@/domain/billing";
import type { OrgType } from "@/generated/prisma/client";
import { entitlements, period, subjectKey, type Subject } from "@/server/billing";
import { db } from "@/server/db";
import { gatewaysFor } from "@/server/payments";
import { ActionButton, ActionForm, Submit } from "./form";
import { date, Notice, PageHeader, Panel, Stat, Stats, Status, Table } from "./kit";

const cap = (n: number) => (n === -1 ? "Unlimited" : n);
export async function BillingView({ subject, audience, countryCode, canPay, usage = [] }: { subject: Subject; audience: "CANDIDATE" | OrgType; countryCode: string | null; canPay: boolean; usage?: [string, number, keyof Limits][] }) {
  const [ent, plans, payments, ai] = await Promise.all([
    entitlements(subject), db.plan.findMany({ where: { active: true, audience }, include: { prices: { where: { countryCode: countryCode ?? "" } } }, orderBy: { position: "asc" } }),
    db.payment.findMany({ where: "orgId" in subject ? { orgId: subject.orgId } : { userId: subject.userId }, include: { plan: true }, orderBy: { createdAt: "desc" }, take: 30 }), db.usageCounter.findUnique({ where: { subject_metric_period: { subject: subjectKey(subject), metric: "ai", period: period() } } }),
  ]);
  const paid = ent.status !== "NONE" && ent.active;
  return (
    <>
      <PageHeader title="Plan and billing" description="Plans cover one month or one year. Nothing is charged automatically: we remind you before a period ends." />
      <div className="grid gap-6">
        <Panel title={ent.planName} action={ent.status !== "NONE" && <Status value={ent.status} map={{ TRIALING: "Trial", ACTIVE: "Active", CANCELLED: "Ends soon", EXPIRED: "Ended" }} />}>
          <p className="text-sm text-muted-foreground">{paid ? `${ent.status === "TRIALING" ? "Trial ends" : "Paid until"} ${date(ent.endsAt)}.` : ent.active ? "You are on the free plan." : "You have no active plan."}</p>
          {paid && canPay && (ent.status === "CANCELLED" ? <div className="mt-3"><ActionButton action={changeRenewal} values={{ resume: "1" }}>Keep this plan</ActionButton></div> : ent.status === "ACTIVE" && <div className="mt-3"><ActionButton action={changeRenewal} values={{}} confirm="Cancel this plan? You keep access until the paid period ends.">Cancel plan</ActionButton></div>)}
          {(usage.length > 0 || ent.limits.aiCredits > 0) && <div className="mt-4"><Stats>{usage.map(([l, n, k]) => <Stat key={l} label={l} value={`${n} of ${cap(ent.limits[k] as number)}`} />)}<Stat label="AI credits this month" value={`${ai?.count ?? 0} of ${cap(ent.limits.aiCredits)}`} note="Used only by the outside AI provider" /></Stats></div>}
        </Panel>
        {!canPay && <Notice>Only owners and admins can change the plan.</Notice>}
        <div className="grid gap-4 lg:grid-cols-3">
          {await Promise.all(plans.filter((p) => p.customPriced || p.monthlyUsd > 0).map(async (p) => {
            const l = p.prices[0], cur = l?.currency ?? "USD", gws = await gatewaysFor(countryCode, cur);
            return (
              <Panel key={p.code} title={p.name} description={p.tagline} className="flex flex-col">
                <ul className="mb-4 grid list-disc gap-1 pl-5 text-sm">{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
                {p.customPriced ? <p className="mt-auto text-sm">Priced on your clients, volume and team size. <a href="/support" className="link">Contact us</a> to agree terms.</p>
                  : !gws.length ? <p className="mt-auto text-sm text-muted-foreground"><strong className="text-foreground">{formatMoney(l?.monthly ?? p.monthlyUsd, cur)} per month.</strong> Online payment is not available in your country yet. <a href="/support" className="link">Contact us</a> to pay another way.</p>
                  : canPay && <ActionForm action={checkout} className="mt-auto grid gap-3"><input type="hidden" name="planCode" value={p.code} />
                    <label className="grid gap-1 text-sm">Billing period<select name="interval" className="field h-9 py-0"><option value="MONTH">{formatMoney(l?.monthly ?? p.monthlyUsd, cur)} for one month</option><option value="YEAR">{formatMoney(l?.yearly ?? p.yearlyUsd, cur)} for one year</option></select></label>
                    <label className="grid gap-1 text-sm">Pay with<select name="provider" className="field h-9 py-0">{gws.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select></label>
                    <Submit>{ent.planCode === p.code && ent.status === "ACTIVE" ? "Extend" : "Choose"} {p.name}</Submit></ActionForm>}
              </Panel>);
          }))}
        </div>
        <section><h2 className="mb-3 text-lg font-semibold">Payment history</h2>{payments.length ? <Table head={["Date", "Plan", "Amount", "Method", "Status"]}>{payments.map((p) => <tr key={p.id}><td className="whitespace-nowrap">{date(p.createdAt)}</td><td>{p.plan.name}, {p.interval === "YEAR" ? "one year" : "one month"}</td><td className="whitespace-nowrap tabular-nums">{formatMoney(p.amount, p.currency)}</td><td>{p.provider.replace("_", " ")}</td><td><Status value={p.status} map={{ PENDING: "Not finished", AWAITING_CONFIRMATION: "Being confirmed", SUCCEEDED: "Paid", FAILED: "Failed" }} />{p.provider === "mobile_money" && p.status === "PENDING" && <a href={`/billing/manual?reference=${p.reference}`} className="link ml-2 text-xs">Finish</a>}</td></tr>)}</Table> : <p className="text-sm text-muted-foreground">No payments yet.</p>}</section>
      </div>
    </>
  );
}
