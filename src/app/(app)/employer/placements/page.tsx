import { notFound } from "next/navigation";
import { feeAction } from "@/app/actions/employer";
import { AutoSelect } from "@/components/form";
import { date, Empty, PageHeader, Stat, Stats, Status, Table } from "@/components/kit";
import { db } from "@/server/db";
import { hasRole, requireOrg } from "@/server/guard";

export const metadata = { title: "Placements" };
export default async function Page() {
  const c = await requireOrg();
  if (c.org.type !== "AGENCY") notFound();
  const list = await db.placement.findMany({ where: { orgId: c.org.id }, include: { client: true }, orderBy: { startDate: "desc" } });
  // Fees in different currencies are never added together.
  const sum = (s: string[]) => { const m = new Map<string, number>(); for (const p of list) if (s.includes(p.feeStatus)) m.set(p.currency, (m.get(p.currency) ?? 0) + p.feeAmount); return [...m].map(([k, v]) => `${k} ${v.toLocaleString("en")}`).join(", ") || "0"; };
  return (
    <><PageHeader title="Placements" description="Move a candidate to Hired, then record the placement on their application." />
      {list.length ? <div className="grid gap-6"><Stats><Stat label="Placements" value={list.length} /><Stat label="Fees to invoice" value={sum(["PENDING"])} /><Stat label="Invoiced" value={sum(["INVOICED"])} /><Stat label="Paid" value={sum(["PAID"])} /></Stats><Table head={["Candidate", "Client", "Starts", "Fee", "Fee status"]}>{list.map((p) => <tr key={p.id}><td><p className="font-medium">{p.candidateName}</p><p className="text-muted-foreground">{p.roleTitle}</p></td><td>{p.client?.name ?? "No client"}</td><td className="whitespace-nowrap">{date(p.startDate)}</td><td className="whitespace-nowrap tabular-nums">{p.currency} {p.feeAmount.toLocaleString("en")}</td><td>{hasRole(c, "RECRUITER") ? <AutoSelect action={feeAction} name="feeStatus" values={{ id: p.id }} options={{ PENDING: "To invoice", INVOICED: "Invoiced", PAID: "Paid", WAIVED: "Waived" }} defaultValue={p.feeStatus} label={`Fee status for ${p.candidateName}`} /> : <Status value={p.feeStatus} />}</td></tr>)}</Table></div> : <Empty title="No placements yet" href="/employer/applications" cta="Go to applications" />}</>
  );
}
