import { JobForm } from "@/components/employer-forms";
import { Notice, PageHeader } from "@/components/kit";
import { hasRole, or404, requireOrg } from "@/server/guard";
import { jobFormProps } from "@/server/job-form";
import { orgJob } from "@/server/jobs";

export const metadata = { title: "Edit job" };
export const maxDuration = 120;
export default async function Page({ params }: PageProps<"/employer/jobs/[id]/edit">) {
  const c = await requireOrg(), { id } = await params, j = await or404(orgJob(c.org.id, id));
  return <><PageHeader back={[`/employer/jobs/${id}`, j.title]} title="Edit job" />{hasRole(c, "RECRUITER") ? <>{j.status === "PUBLISHED" && <Notice className="mb-6">This job is live. Changes are checked again when you save.</Notice>}<JobForm {...await jobFormProps(c, j)} /></> : <Notice>You need the recruiter role to edit jobs.</Notice>}</>;
}
