import { userStatus } from "@/app/actions/admin";
import { Decide, Filter, paramsOf, pick } from "@/components/admin-kit";
import { countryName, date, PageHeader, Pager, Status, Table } from "@/components/kit";
import type { UserRole } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { requireAdmin } from "@/server/guard";

export const metadata = { title: "Users" };
export default async function Page({ searchParams }: PageProps<"/admin/users">) {
  await requireAdmin();
  const sp = await searchParams, q = pick(sp, "q"), role = pick(sp, "role"), page = Math.max(1, Number(pick(sp, "page")) || 1);
  const where = { ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { email: { contains: q, mode: "insensitive" as const } }] } : {}), ...(["CANDIDATE", "EMPLOYER", "ADMIN"].includes(role) ? { role: role as UserRole } : {}) };
  const [list, total] = await Promise.all([db.user.findMany({ where, include: { memberships: { include: { org: { select: { name: true } } } } }, orderBy: { createdAt: "desc" }, skip: (page - 1) * 30, take: 30 }), db.user.count({ where })]);
  return <><PageHeader title="Users" description={`${total} found. CVs and applications are not shown here.`} /><Filter q={q} name="role" value={role} placeholder="Name or email" options={{ "": "Any role", CANDIDATE: "Job seekers", EMPLOYER: "Employers", ADMIN: "Administrators" }} /><Table head={["User", "Role", "Joined", "Status", "Change"]}>{list.map((u) => <tr key={u.id}><td><p className="font-medium">{u.name}</p><p className="text-muted-foreground">{u.email}</p></td><td>{u.role ? { CANDIDATE: "Job seeker", EMPLOYER: "Employer", ADMIN: "Administrator" }[u.role] : "Not set up"}<p className="text-muted-foreground">{u.memberships[0]?.org.name ?? countryName(u.countryCode)}</p></td><td className="whitespace-nowrap">{date(u.createdAt)}</td><td><Status value={u.status} /></td><td>{u.role !== "ADMIN" && <Decide action={userStatus} id={u.id} name="reason" placeholder="Reason" yes={u.status === "SUSPENDED" ? ["restore", "Restore"] : undefined} no={u.status === "ACTIVE" ? ["suspend", "Suspend"] : undefined} />}</td></tr>)}</Table><Pager page={page} pages={Math.ceil(total / 30)} params={paramsOf(sp)} /></>;
}
