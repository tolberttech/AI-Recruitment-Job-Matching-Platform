import { JobForm } from "@/components/employer-forms";
import { Notice, PageHeader } from "@/components/kit";
import { hasRole, requireOrg } from "@/server/guard";
import { jobFormProps } from "@/server/job-form";

export const metadata = { title: "Post a job" };
export const maxDuration = 120;
export default async function Page() {
  const c = await requireOrg();
  return <><PageHeader back={["/employer/jobs", "Jobs"]} title="Post a job" />{hasRole(c, "RECRUITER") ? <JobForm {...await jobFormProps(c)} /> : <Notice>You need the recruiter role to post jobs.</Notice>}</>;
}
