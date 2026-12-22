import { Filter, paramsOf, pick } from "@/components/admin-kit";
import { Empty, PageHeader, Pager, Table } from "@/components/kit";
import { db } from "@/server/db";
import { requireAdmin } from "@/server/guard";

export const metadata = { title: "Audit log" };
export default async function Page({ searchParams }: PageProps<"/admin/audit">) {
  await requireAdmin();
  const sp = await searchParams, q = pick(sp, "q"), action = pick(sp, "action"), page = Math.max(1, Number(pick(sp, "page")) || 1);
  const where = { ...(q ? { OR: [{ actor: { contains: q, mode: "insensitive" as const } }, { target: { contains: q } }] } : {}), ...(action ? { action } : {}) };
  const [list, total, actions] = await Promise.all([db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * 50, take: 50 }), db.auditLog.count({ where }), db.auditLog.groupBy({ by: ["action"], orderBy: { action: "asc" } })]);
  return <><PageHeader title="Audit log" description="Sensitive actions by staff, employers and the system. Entries cannot be edited here." /><Filter q={q} name="action" value={action} placeholder="Actor or record ID" options={{ "": "Any action", ...Object.fromEntries(actions.map((a) => [a.action, a.action])) }} />{list.length ? <Table head={["When (UTC)", "Actor", "Action", "Record", "Detail"]}>{list.map((l) => <tr key={l.id}><td className="whitespace-nowrap tabular-nums">{l.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td><td>{l.actor}</td><td><code className="text-xs">{l.action}</code></td><td className="max-w-40 truncate text-xs">{l.target}</td><td className="max-w-72 text-xs [overflow-wrap:anywhere] text-muted-foreground">{l.detail ? JSON.stringify(l.detail) : ""}</td></tr>)}</Table> : <Empty title="No entries found" />}<Pager page={page} pages={Math.ceil(total / 50)} params={paramsOf(sp)} /></>;
}
