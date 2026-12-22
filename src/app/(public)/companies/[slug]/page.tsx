import { notFound } from "next/navigation";
import { countryName, JobCard, Logo, Verified } from "@/components/kit";
import { ReportForm } from "@/components/report-form";
import { db } from "@/server/db";
import { currentUser } from "@/server/guard";
import { jobCard } from "@/server/jobs";
import { liveJob } from "@/server/matching";

export default async function Page({ params }: PageProps<"/companies/[slug]">) {
  const o = await db.organization.findUnique({ where: { slug: (await params).slug }, include: { jobs: { where: liveJob(), include: jobCard, orderBy: { publishedAt: "desc" } } } });
  if (!o || o.status !== "ACTIVE") notFound();
  const user = await currentUser();
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="flex gap-4"><Logo org={o} size="size-16" /><div><h1 className="text-3xl font-semibold">{o.name}</h1><p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground"><span>{[o.industry, [o.city, countryName(o.countryCode)].filter(Boolean).join(", "), o.size].filter(Boolean).join(" · ")}</span>{o.verification === "VERIFIED" ? <Verified /> : <span>Not verified yet</span>}</p>{o.website && <a href={o.website} rel="noreferrer nofollow" target="_blank" className="link text-sm">{o.website.replace(/^https?:\/\//, "")}</a>}</div></div>
      {o.about && <p className="mt-6 whitespace-pre-line">{o.about}</p>}
      <h2 className="mt-8 mb-3 text-xl font-semibold">Open jobs</h2>
      {o.jobs.length ? <div className="grid gap-3">{o.jobs.map((j) => <JobCard key={j.id} job={j} />)}</div> : <p className="text-muted-foreground">No open jobs right now.</p>}
      {user && <div className="mt-8 max-w-md"><ReportForm target="ORGANIZATION" targetId={o.id} label="Report this organisation" /></div>}
    </div>
  );
}
