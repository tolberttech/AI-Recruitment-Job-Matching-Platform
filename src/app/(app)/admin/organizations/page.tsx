import Link from "next/link";
import { Filter, paramsOf, pick } from "@/components/admin-kit";
import { countryName, date, PageHeader, Pager, Status, Table } from "@/components/kit";
import { VERIFICATION } from "@/domain/labels";
import type { VerificationStatus } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { requireAdmin } from "@/server/guard";

export const metadata = { title: "Organisations" };
export default async function Page({ searchParams }: PageProps<"/admin/organizations">) {
  await requireAdmin();
  const sp = await searchParams, q = pick(sp, "q"), status = pick(sp, "status"), page = Math.max(1, Number(pick(sp, "page")) || 1);
  const where = { ...(q ? { name: { contains: q, mode: "insensitive" as const } } : {}), ...(status in VERIFICATION ? { verification: status as VerificationStatus } : {}) };
  const [list, total] = await Promise.all([db.organization.findMany({ where, include: { _count: { select: { jobs: true, members: true } } }, orderBy: { createdAt: "desc" }, skip: (page - 1) * 30, take: 30 }), db.organization.count({ where })]);
  return <><PageHeader title="Organisations" description={`${total} found`} /><Filter q={q} name="status" value={status} placeholder="Search by name" options={{ "": "Any verification", ...VERIFICATION }} /><Table head={["Organisation", "Type", "Verification", "Account", "Jobs", "Joined"]}>{list.map((o) => <tr key={o.id}><td><Link href={`/admin/organizations/${o.id}`} className="link">{o.name}</Link><p className="text-muted-foreground">{[o.city, countryName(o.countryCode)].filter(Boolean).join(", ")}</p></td><td>{o.type === "AGENCY" ? "Agency" : "Employer"}</td><td><Status value={o.verification} map={VERIFICATION} /></td><td><Status value={o.status} /></td><td className="tabular-nums">{o._count.jobs}</td><td className="whitespace-nowrap">{date(o.createdAt)}</td></tr>)}</Table><Pager page={page} pages={Math.ceil(total / 30)} params={paramsOf(sp)} /></>;
}
