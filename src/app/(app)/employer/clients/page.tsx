import Link from "next/link";
import { notFound } from "next/navigation";
import { clientAction } from "@/app/actions/employer";
import { ActionForm, Input, Select, Submit, Textarea } from "@/components/form";
import { Empty, PageHeader, Panel, Tag } from "@/components/kit";
import { INDUSTRIES } from "@/domain/labels";
import type { AgencyClient } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { hasRole, requireOrg } from "@/server/guard";

export const metadata = { title: "Clients" };
const F = ({ c }: { c?: AgencyClient }) => <ActionForm action={clientAction} reset={!c} className="grid gap-3 sm:grid-cols-2">{c && <input type="hidden" name="id" value={c.id} />}<Input label="Client name" name="name" defaultValue={c?.name} required /><Select label="Industry" name="industry" options={INDUSTRIES} blank="Choose an industry" defaultValue={c?.industry} /><Input label="Contact person" name="contactName" defaultValue={c?.contactName} optional /><Input label="Contact email" name="contactEmail" type="email" defaultValue={c?.contactEmail} optional /><Input label="Placement fee, % of pay" name="feePercent" type="number" min={0} max={100} step="0.1" defaultValue={c?.feePercent ?? ""} optional /><Textarea wrap="sm:col-span-2" label="Notes" name="notes" rows={2} defaultValue={c?.notes} optional />{c ? <Select label="Status" name="active" options={{ true: "Active", false: "Inactive" }} defaultValue={String(c.active)} /> : <input type="hidden" name="active" value="true" />}<Submit className="w-fit sm:col-span-2">{c ? "Save client" : "Add client"}</Submit></ActionForm>;
export default async function Page() {
  const c = await requireOrg(), edit = hasRole(c, "RECRUITER");
  if (c.org.type !== "AGENCY") notFound();
  const list = await db.agencyClient.findMany({ where: { orgId: c.org.id }, include: { jobs: { select: { status: true, _count: { select: { applications: { where: { withdrawnAt: null } } } } } }, _count: { select: { placements: true } } }, orderBy: [{ active: "desc" }, { name: "asc" }] });
  return (
    <><PageHeader title="Clients" description={`${list.filter((x) => x.active).length} active`} />
      <div className="grid gap-4">
        {list.map((x) => <Panel key={x.id} title={x.name} description={[x.industry, x.contactName, x.contactEmail].filter(Boolean).join(" · ")} action={!x.active && <Tag>Inactive</Tag>}>
          <p className="text-sm"><Link href={`/employer/jobs?client=${x.id}`} className="link">{x.jobs.filter((j) => j.status === "PUBLISHED").length} live of {x.jobs.length} jobs</Link> · <Link href={`/employer/applications?client=${x.id}`} className="link">{x.jobs.reduce((n, j) => n + j._count.applications, 0)} applications</Link> · {x._count.placements} placements{x.feePercent !== null && ` · ${x.feePercent}% fee`}</p>
          {edit && <div className="mt-3 flex flex-wrap items-start gap-4 text-sm"><a className="link" href={`/api/reports/applications?client=${x.id}`}>Download client report</a><details className="w-full"><summary className="font-medium">Edit client</summary><div className="mt-3"><F c={x} /></div></details></div>}
        </Panel>)}
        {!list.length && <Empty title="No clients yet">Add a client, then choose it when you post a job.</Empty>}
        {edit && <Panel title="Add a client"><F /></Panel>}
      </div></>
  );
}
