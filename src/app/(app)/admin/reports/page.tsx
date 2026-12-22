import Link from "next/link";
import { report } from "@/app/actions/admin";
import { Decide, pick } from "@/components/admin-kit";
import { ago, Empty, PageHeader, Panel, Status } from "@/components/kit";
import { db } from "@/server/db";
import { requireAdmin } from "@/server/guard";

export const metadata = { title: "Reports" };
export default async function Page({ searchParams }: PageProps<"/admin/reports">) {
  await requireAdmin();
  const closed = pick(await searchParams, "view") === "closed";
  const list = await db.report.findMany({ where: { status: closed ? { not: "OPEN" } : "OPEN" }, include: { reporter: { select: { name: true, email: true } } }, orderBy: { createdAt: closed ? "desc" : "asc" }, take: 100 });
  const ids = (t: string) => list.filter((r) => r.target === t).map((r) => r.targetId);
  const [jobs, orgs, people] = await Promise.all([db.job.findMany({ where: { id: { in: ids("JOB") } }, select: { id: true, title: true, org: { select: { id: true, name: true } } } }), db.organization.findMany({ where: { id: { in: ids("ORGANIZATION") } }, select: { id: true, name: true } }), db.candidateProfile.findMany({ where: { id: { in: ids("CANDIDATE") } }, select: { id: true, user: { select: { name: true, email: true } } } })]);
  const what = (r: (typeof list)[number]) => { const j = jobs.find((x) => x.id === r.targetId), o = orgs.find((x) => x.id === r.targetId), p = people.find((x) => x.id === r.targetId); return j ? <><Link href={`/admin/jobs?q=${encodeURIComponent(j.title)}&status=`} className="link">{j.title}</Link> by <Link href={`/admin/organizations/${j.org.id}`} className="link">{j.org.name}</Link></> : o ? <Link href={`/admin/organizations/${o.id}`} className="link">{o.name}</Link> : p ? <Link href={`/admin/users?q=${encodeURIComponent(p.user.email)}`} className="link">{p.user.name}</Link> : "No longer exists"; };
  return <><PageHeader title="Reports"><Link href={closed ? "?" : "?view=closed"} className="link text-sm">{closed ? "Open reports" : "Closed reports"}</Link></PageHeader>{list.length ? <div className="grid gap-4">{list.map((r) => <Panel key={r.id} title={r.reason} description={what(r)} action={<Status value={r.status} />}>{r.details && <p className="mb-3 text-sm whitespace-pre-line [overflow-wrap:anywhere]">{r.details}</p>}<p className="mb-3 text-xs text-muted-foreground">Reported by {r.reporter ? `${r.reporter.name} (${r.reporter.email})` : "a deleted account"}, {ago(r.createdAt)}</p>{r.status === "OPEN" ? <><p className="mb-2 text-sm text-muted-foreground">Take down the job or suspend the account first if needed, then record what you decided.</p><Decide action={report} id={r.id} name="resolution" placeholder="What you decided" yes={["action", "Action taken"]} no={["dismiss", "No breach"]} /></> : <p className="text-sm">{r.resolution}</p>}</Panel>)}</div> : <Empty title={closed ? "No closed reports" : "No open reports"} />}</>;
}
