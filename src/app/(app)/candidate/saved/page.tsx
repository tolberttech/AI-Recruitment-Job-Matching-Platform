import Link from "next/link";
import { toggleSaved, updateSearch } from "@/app/actions/candidate";
import { ActionButton, AutoSelect } from "@/components/form";
import { Empty, JobCard, PageHeader, Panel, Tag } from "@/components/kit";
import { db } from "@/server/db";
import { requireCandidate } from "@/server/guard";
import { jobCard } from "@/server/jobs";

export const metadata = { title: "Saved jobs and alerts" };
export default async function Page() {
  const { profile } = await requireCandidate();
  const [saved, searches] = await Promise.all([db.savedJob.findMany({ where: { profileId: profile.id }, include: { job: { include: jobCard } }, orderBy: { createdAt: "desc" } }), db.savedSearch.findMany({ where: { profileId: profile.id }, orderBy: { createdAt: "desc" } })]);
  return (
    <>
      <PageHeader title="Saved jobs and alerts" />
      <Panel title="Job alerts" className="mb-6">{searches.length ? <ul className="grid gap-3">{searches.map((s) => <li key={s.id} className="flex flex-wrap items-center gap-2"><Link href={`/jobs?${s.query}`} className="link mr-auto">{s.name}</Link><AutoSelect action={updateSearch} name="frequency" label={`Alert frequency for ${s.name}`} values={{ id: s.id }} defaultValue={s.frequency} options={{ DAILY: "Daily", WEEKLY: "Weekly", OFF: "Off" }} /><ActionButton action={updateSearch} values={{ id: s.id, remove: "1" }} variant="ghost">Delete</ActionButton></li>)}</ul> : <p className="text-sm text-muted-foreground">Search for jobs, then choose &quot;Save search&quot; at the bottom of the results to get alerts.</p>}</Panel>
      <h2 className="mb-3 text-lg font-semibold">Saved jobs</h2>
      {saved.length ? <div className="grid gap-3">{saved.map(({ job }) => <JobCard key={job.id} job={job} footer={(job.status !== "PUBLISHED" || !job.expiresAt || job.expiresAt < new Date()) && <Tag tone="warn" className="mt-2">No longer accepting applications</Tag>} action={<ActionButton action={toggleSaved} values={{ jobId: job.id }} size="xs">Remove</ActionButton>} />)}</div> : <Empty title="No saved jobs" href="/jobs" cta="Find jobs" />}
    </>
  );
}
