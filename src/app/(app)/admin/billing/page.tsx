import Link from "next/link";
import { manualPayment } from "@/app/actions/admin";
import { ActionButton } from "@/components/form";
import { date, PageHeader, Panel, Status, Table } from "@/components/kit";
import { formatMoney } from "@/domain/billing";
import { db } from "@/server/db";
import { requireAdmin } from "@/server/guard";

export const metadata = { title: "Billing" };
export default async function Page() {
  await requireAdmin();
  const [waiting, payments, subs] = await Promise.all([db.payment.findMany({ where: { status: "AWAITING_CONFIRMATION" }, include: { plan: true }, orderBy: { createdAt: "asc" } }), db.payment.findMany({ include: { plan: true }, orderBy: { createdAt: "desc" }, take: 50 }), db.subscription.findMany({ include: { plan: true, org: { select: { id: true, name: true } }, user: { select: { name: true } } }, orderBy: { currentPeriodEnd: "asc" }, where: { currentPeriodEnd: { gt: new Date() } }, take: 100 })]);
  return (
    <><PageHeader title="Billing" />
      <div className="grid gap-6">
        <Panel title="Mobile money to confirm" description="Check the transaction in your merchant account before you confirm.">{waiting.length ? <ul className="divide-y">{waiting.map((p) => <li key={p.id} className="flex flex-wrap items-center gap-3 py-3 text-sm"><div className="mr-auto"><p className="font-medium">{formatMoney(p.amount, p.currency)} · {p.payerLabel}</p><p className="text-muted-foreground">{p.plan.name} · {date(p.createdAt)} · transaction <code>{p.externalId}</code></p></div><ActionButton action={manualPayment} values={{ id: p.id, do: "confirm" }} variant="default" confirm="Confirm that this money arrived?">Money received</ActionButton><ActionButton action={manualPayment} values={{ id: p.id, do: "reject" }}>Not received</ActionButton></li>)}</ul> : <p className="text-sm text-muted-foreground">Nothing waiting.</p>}</Panel>
        <section><h2 className="mb-3 text-lg font-semibold">Active subscriptions</h2>{subs.length ? <Table head={["Subscriber", "Plan", "Status", "Ends"]}>{subs.map((s) => <tr key={s.id}><td>{s.org ? <Link href={`/admin/organizations/${s.org.id}`} className="link">{s.org.name}</Link> : s.user?.name}</td><td>{s.plan.name}</td><td><Status value={s.status} /></td><td className="whitespace-nowrap">{date(s.currentPeriodEnd)}</td></tr>)}</Table> : <p className="text-sm text-muted-foreground">None yet.</p>}</section>
        <section><h2 className="mb-3 text-lg font-semibold">Recent payments</h2>{payments.length ? <Table head={["Date", "Payer", "Plan", "Amount", "Method", "Status"]}>{payments.map((p) => <tr key={p.id}><td className="whitespace-nowrap">{date(p.createdAt)}</td><td>{p.payerLabel}<p className="text-xs text-muted-foreground">{p.reference}</p></td><td>{p.plan.name}</td><td className="whitespace-nowrap tabular-nums">{formatMoney(p.amount, p.currency)}</td><td>{p.provider.replace("_", " ")}</td><td><Status value={p.status} /></td></tr>)}</Table> : <p className="text-sm text-muted-foreground">None yet.</p>}</section>
      </div></>
  );
}
