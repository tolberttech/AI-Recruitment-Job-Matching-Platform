import Link from "next/link";
import { date, Empty, PageHeader, Status, Table } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { JOB_STATUS } from "@/domain/labels";
import { db } from "@/server/db";
import { hasRole, requireOrg } from "@/server/guard";

export const metadata = { title: "Jobs" };
export default async function Page({ searchParams }: PageProps<"/employer/jobs">) {
  const c = await requireOrg(), { client } = await searchParams;
  const jobs = await db.job.findMany({ where: { orgId: c.org.id, ...(typeof client === "string" ? { clientId: client } : {}) }, include: { client: true, department: true, _count: { select: { applications: { where: { withdrawnAt: null } }, views: true } } }, orderBy: { createdAt: "desc" } });
  const used = jobs.filter((j) => ["PUBLISHED", "PENDING_REVIEW"].includes(j.status)).length, cap = c.ent.limits.activeJobs;
  return (
    <><PageHeader title="Jobs" description={typeof client === "string" ? "Jobs for one client" : `${used} of ${cap === -1 ? "unlimited" : cap} active postings in use`}>{hasRole(c, "RECRUITER") && <Button asChild><Link href="/employer/jobs/new">Post a job</Link></Button>}</PageHeader>
      {jobs.length ? <Table head={["Job", "Status", "Applications", "Views", "Closes"]}>{jobs.map((j) => <tr key={j.id}><td><Link href={`/employer/jobs/${j.id}`} className="link">{j.title}</Link><p className="text-muted-foreground">{[j.client?.name, j.department?.name, j.city].filter(Boolean).join(" · ")}</p></td><td><Status value={j.status} map={JOB_STATUS} /></td><td className="tabular-nums"><Link className="link" href={`/employer/applications?job=${j.id}`}>{j._count.applications}</Link></td><td className="tabular-nums">{j._count.views}</td><td className="whitespace-nowrap">{date(j.expiresAt) || "Not set"}</td></tr>)}</Table> : <Empty title="No jobs yet" href="/employer/jobs/new" cta="Post a job">Write the advert yourself or start from a draft.</Empty>}</>
  );
}
