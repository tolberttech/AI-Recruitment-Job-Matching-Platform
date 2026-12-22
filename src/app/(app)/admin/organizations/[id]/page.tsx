import Link from "next/link";
import { notFound } from "next/navigation";
import { grant, orgStatus, verification } from "@/app/actions/admin";
import { Decide } from "@/components/admin-kit";
import { ActionForm, Input, Select, Submit, Textarea } from "@/components/form";
import { countryName, date, PageHeader, Panel, Status, Table } from "@/components/kit";
import { formatMoney } from "@/domain/billing";
import { JOB_STATUS, MEMBER_ROLES, VERIFICATION } from "@/domain/labels";
import { entitlements } from "@/server/billing";
import { db } from "@/server/db";
import { requireAdmin } from "@/server/guard";

export const metadata = { title: "Organisation" };
export default async function Page({ params }: PageProps<"/admin/organizations/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const o = await db.organization.findUnique({ where: { id }, include: { members: { include: { user: { select: { name: true, email: true } } } }, jobs: { orderBy: { createdAt: "desc" }, take: 20 } } });
  if (!o) notFound();
  const [ent, plans, reports, payments, log] = await Promise.all([entitlements({ orgId: id }), db.plan.findMany({ where: { audience: o.type }, orderBy: { position: "asc" } }), db.report.count({ where: { targetId: id } }), db.payment.findMany({ where: { orgId: id }, orderBy: { createdAt: "desc" }, take: 10 }), db.auditLog.findMany({ where: { target: id }, orderBy: { createdAt: "desc" }, take: 10 })]);
  return (
    <><PageHeader back={["/admin/organizations", "Organisations"]} title={o.name} description={[o.type === "AGENCY" ? "Agency" : "Employer", o.industry, o.city, countryName(o.countryCode)].filter(Boolean).join(" · ")}><Status value={o.verification} map={VERIFICATION} /><Status value={o.status} /></PageHeader>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Verification"><dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">{([["Registration", o.registrationNumber || "Not given"], ["Website", o.website || "Not given"], ["Employer's note", o.verificationNote || "None"], ["Last decision", o.verificationReason || "None"], ["Reports", String(reports)]] as const).map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="[overflow-wrap:anywhere]">{v}</dd></div>)}</dl><Decide action={verification} id={id} name="reason" placeholder="Reason or evidence checked" yes={o.verification !== "VERIFIED" ? ["approve", "Verify"] : undefined} no={["PENDING", "VERIFIED"].includes(o.verification) ? ["decline", o.verification === "VERIFIED" ? "Remove badge" : "Decline"] : undefined} /></Panel>
        <Panel title="Account status"><p className="mb-4 text-sm text-muted-foreground">Suspending hides every job straight away and blocks changes by the team.</p><Decide action={orgStatus} id={id} name="reason" placeholder="Reason, sent to the owner" yes={o.status === "SUSPENDED" ? ["restore", "Restore"] : undefined} no={o.status === "ACTIVE" ? ["suspend", "Suspend"] : undefined} /></Panel>
        <Panel title="Plan" description={`${ent.planName}${ent.endsAt ? `, until ${date(ent.endsAt)}` : ""}`}><ActionForm action={grant} className="grid gap-3 sm:grid-cols-2"><input type="hidden" name="orgId" value={id} /><Select label="Activate plan" name="planCode" options={Object.fromEntries(plans.map((p) => [p.code, p.name]))} /><Input label="Days" name="days" type="number" min={1} max={1100} defaultValue={30} /><Textarea wrap="sm:col-span-2" label="Agreed limits" name="overrides" rows={2} optional placeholder='{"seats": 25, "clients": 40}' hint="JSON. Replaces the plan's limits for this organisation only. -1 means unlimited." /><Submit className="w-fit">Activate</Submit></ActionForm></Panel>
        <Panel title="Members"><ul className="grid gap-2 text-sm">{o.members.map((m) => <li key={m.id}>{m.user.name} · {MEMBER_ROLES[m.role]}<p className="text-muted-foreground">{m.user.email}</p></li>)}</ul></Panel>
        <Panel title="Recent jobs"><ul className="grid gap-2 text-sm">{o.jobs.map((j) => <li key={j.id} className="flex justify-between gap-2"><Link href={`/admin/jobs?q=${encodeURIComponent(j.title)}&status=`} className="link">{j.title}</Link><Status value={j.status} map={JOB_STATUS} /></li>)}{!o.jobs.length && <li className="text-muted-foreground">None</li>}</ul></Panel>
        <Panel title="Payments">{payments.length ? <Table head={["Date", "Amount", "Status"]}>{payments.map((p) => <tr key={p.id}><td>{date(p.createdAt)}</td><td>{formatMoney(p.amount, p.currency)}</td><td><Status value={p.status} /></td></tr>)}</Table> : <p className="text-sm text-muted-foreground">None</p>}</Panel>
        <Panel title="Audit history" className="lg:col-span-2"><ul className="grid gap-1 text-sm">{log.map((l) => <li key={l.id}><code className="text-xs">{l.action}</code> by {l.actor}, {date(l.createdAt)}</li>)}{!log.length && <li className="text-muted-foreground">None</li>}</ul></Panel>
      </div></>
  );
}
