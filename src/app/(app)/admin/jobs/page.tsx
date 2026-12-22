import Link from "next/link";
import { moderate, sponsor } from "@/app/actions/admin";
import { Decide, Filter, paramsOf, pick } from "@/components/admin-kit";
import { ActionForm, Submit } from "@/components/form";
import { countryName, date, Empty, PageHeader, Pager, Panel, Status, Tag, Verified } from "@/components/kit";
import { JOB_STATUS } from "@/domain/labels";
import type { JobStatus } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { requireAdmin } from "@/server/guard";

export const metadata = { title: "Job moderation" };
export default async function Page({ searchParams }: PageProps<"/admin/jobs">) {
  await requireAdmin();
  const sp = await searchParams, q = pick(sp, "q"), status = sp.status === undefined ? "PENDING_REVIEW" : pick(sp, "status"), page = Math.max(1, Number(pick(sp, "page")) || 1);
  const where = { ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" as const } }, { org: { name: { contains: q, mode: "insensitive" as const } } }] } : {}), ...(status in JOB_STATUS ? { status: status as JobStatus } : {}) };
  const [jobs, total] = await Promise.all([db.job.findMany({ where, include: { org: true }, orderBy: [{ riskScore: "desc" }, { updatedAt: "asc" }], skip: (page - 1) * 20, take: 20 }), db.job.count({ where })]);
  return (
    <><PageHeader title="Job moderation" description={`${total} found, highest risk first`} /><Filter q={q} name="status" value={status} placeholder="Title or organisation" options={{ PENDING_REVIEW: "In review", "": "Any status", PUBLISHED: "Published", REJECTED: "Not approved", CLOSED: "Closed", EXPIRED: "Expired", DRAFT: "Draft" }} />
      {jobs.length ? <div className="grid gap-4">{jobs.map((j) => { const flags = j.riskFlags as { code: string; label?: string; message?: string }[]; return (
        <Panel key={j.id} title={j.title} description={<><Link href={`/admin/organizations/${j.orgId}`} className="link">{j.org.name}</Link> · {[j.city, countryName(j.countryCode)].filter(Boolean).join(", ")} · updated {date(j.updatedAt)}</>} action={<div className="flex items-center gap-2">{j.org.verification === "VERIFIED" && <Verified />}<Status value={j.status} map={JOB_STATUS} /></div>}>
          <p className="mb-2 flex flex-wrap items-center gap-2 text-sm"><Tag tone={j.riskScore >= 60 ? "bad" : j.riskScore >= 40 ? "warn" : "neutral"}>Risk {j.riskScore} of 100</Tag>{flags.map((f) => <span key={f.code}>{f.label ?? f.message ?? f.code}</span>)}</p>
          <details className="mb-3 text-sm"><summary className="font-medium">Read the advert</summary><p className="mt-2 whitespace-pre-line">{[j.description, j.responsibilities, j.qualifications, j.preferred, j.instructions].filter(Boolean).join("\n\n")}</p>{(j.salaryMin || j.salaryMax) && <p className="mt-2">Pay: {j.salaryCurrency} {j.salaryMin ?? "?"} to {j.salaryMax ?? "?"} per month</p>}</details>
          {j.status === "PENDING_REVIEW" ? <Decide action={moderate} id={j.id} name="note" placeholder="Note to the employer" yes={["approve", "Approve"]} no={["reject", "Reject"]} /> : j.status === "PUBLISHED" && <div className="grid gap-3"><Decide action={moderate} id={j.id} name="note" placeholder="Reason for taking it down" no={["reject", "Take down"]} /><ActionForm action={sponsor} className="flex flex-wrap items-center gap-2 text-sm"><input type="hidden" name="id" value={j.id} /><label className="flex items-center gap-2">Sponsor for<input name="days" type="number" min={0} max={365} defaultValue={7} className="field h-8 w-20" />days</label><Submit size="sm" variant="outline">Set</Submit><span className="text-muted-foreground">{j.sponsoredUntil && j.sponsoredUntil > new Date() ? `Sponsored until ${date(j.sponsoredUntil)}` : "Not sponsored"}. Zero ends it.</span></ActionForm></div>}
        </Panel>); })}</div> : <Empty title={status === "PENDING_REVIEW" ? "The review queue is empty" : "No jobs found"} />}
      <Pager page={page} pages={Math.ceil(total / 20)} params={paramsOf(sp)} /></>
  );
}
