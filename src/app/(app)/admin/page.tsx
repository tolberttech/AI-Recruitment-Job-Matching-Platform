import Link from "next/link";
import { PageHeader, Panel, Stat, Stats, Status, Table } from "@/components/kit";
import { formatMoney } from "@/domain/billing";
import { platformMetrics } from "@/server/analytics";
import { requireAdmin } from "@/server/guard";

export const metadata = { title: "Admin overview" };
export default async function Page() {
  await requireAdmin();
  const m = await platformMetrics(), n = (r: string | null) => m.users.find((u) => u.role === r)?._count ?? 0;
  const queue = ([["Jobs to review", m.pendingJobs, "/admin/jobs"], ["Verification requests", m.orgPending, "/admin/organizations?status=PENDING"], ["Open reports", m.reports, "/admin/reports"], ["Payments to confirm", m.awaiting, "/admin/billing"], ["Support tickets", m.tickets, "/admin/support"]] as const);
  return (
    <><PageHeader title="Overview" />
      <div className="grid gap-6">
        <Panel title="Needs attention"><ul className="divide-y">{queue.map(([l, c, h]) => <li key={l}><Link href={h} className="flex items-center justify-between py-2.5 text-sm hover:text-primary"><span>{l}</span><span className={c ? "rounded bg-sun-soft px-2 font-semibold text-sun-ink tabular-nums" : "text-muted-foreground"}>{c}</span></Link></li>)}</ul></Panel>
        <Stats><Stat label="Job seekers" value={n("CANDIDATE")} href="/admin/users?role=CANDIDATE" /><Stat label="Employer users" value={n("EMPLOYER")} href="/admin/users?role=EMPLOYER" /><Stat label="Organisations" value={m.orgs} note={`${m.verified} verified`} href="/admin/organizations" /><Stat label="New accounts, 30 days" value={m.newUsers} /><Stat label="Live jobs" value={m.live} href="/admin/jobs?status=PUBLISHED" /><Stat label="Applications" value={m.apps} /><Stat label="Hires recorded" value={m.hires} /><Stat label="AI spend, 30 days" value={`$${((m.ai._sum.costMicroUsd ?? 0) / 1e6).toFixed(2)}`} note={`${m.ai._count} calls`} href="/admin/ai" /></Stats>
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Payments received, 30 days">{m.revenue.length ? <Table head={["Currency", "Payments", "Total"]}>{m.revenue.map((r) => <tr key={r.currency}><td>{r.currency}</td><td className="tabular-nums">{r._count}</td><td className="tabular-nums">{formatMoney(r._sum.amount ?? 0, r.currency)}</td></tr>)}</Table> : <p className="text-sm text-muted-foreground">None in this period.</p>}</Panel>
          <Panel title="Current subscriptions">{m.subs.length ? <Table head={["Plan", "Status", "Count"]}>{m.subs.map((s) => <tr key={s.planCode + s.status}><td>{s.planCode}</td><td><Status value={s.status} /></td><td className="tabular-nums">{s._count}</td></tr>)}</Table> : <p className="text-sm text-muted-foreground">None yet.</p>}</Panel>
        </div>
      </div></>
  );
}
