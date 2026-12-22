import { BillingView } from "@/components/billing-view";
import { db } from "@/server/db";
import { hasRole, requireOrg } from "@/server/guard";

export const metadata = { title: "Plan and billing" };
export default async function Page() {
  const c = await requireOrg(), orgId = c.org.id;
  const [jobs, seats, departments, clients] = await Promise.all([db.job.count({ where: { orgId, status: { in: ["PUBLISHED", "PENDING_REVIEW"] } } }), db.orgMember.count({ where: { orgId } }), db.department.count({ where: { orgId } }), db.agencyClient.count({ where: { orgId, active: true } })]);
  return <BillingView subject={{ orgId }} audience={c.org.type} countryCode={c.org.countryCode} canPay={hasRole(c, "ADMIN")} usage={[["Active jobs", jobs, "activeJobs"], ["Team members", seats, "seats"], c.org.type === "AGENCY" ? ["Active clients", clients, "clients"] : ["Departments", departments, "departments"]]} />;
}
