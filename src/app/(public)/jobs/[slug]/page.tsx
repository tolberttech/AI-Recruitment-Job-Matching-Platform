import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ShieldAlert } from "lucide-react";
import { toggleSaved } from "@/app/actions/candidate";
import { ApplyForm } from "@/components/apply-form";
import { ActionButton } from "@/components/form";
import { countryName, date, Factors, FEE_WARNING, JobCard, Lines, Logo, MatchBadge, Notice, Panel, salaryText, Tag, Verified } from "@/components/kit";
import { ReportForm } from "@/components/report-form";
import { Button } from "@/components/ui/button";
import { EDUCATION, EMPLOYMENT_TYPES, LEVELS, WORK_MODES } from "@/domain/labels";
import { entitlements } from "@/server/billing";
import { db } from "@/server/db";
import { appUrl } from "@/server/env";
import { currentUser } from "@/server/guard";
import { similarJobs } from "@/server/jobs";
import { matchOne, profileParts } from "@/server/matching";

const load = cache((slug: string) => db.job.findUnique({ where: { slug }, include: { skills: true, client: true, org: true } }));
export async function generateMetadata({ params }: PageProps<"/jobs/[slug]">): Promise<Metadata> {
  const j = await load((await params).slug);
  return j?.status === "PUBLISHED" ? { title: `${j.title} at ${j.org.name}`, description: j.description.slice(0, 160) } : { title: "Job", robots: { index: false } };
}
export default async function Page({ params, searchParams }: PageProps<"/jobs/[slug]">) {
  const [{ slug }, q, user] = await Promise.all([params, searchParams, currentUser()]);
  const job = await load(slug);
  if (!job || job.org.status !== "ACTIVE") notFound();
  const mine = !!user && (user.role === "ADMIN" || !!(await db.orgMember.count({ where: { orgId: job.orgId, userId: user.id } })));
  const live = job.status === "PUBLISHED" && !!job.expiresAt && job.expiresAt > new Date();
  const p = user?.role === "CANDIDATE" ? await db.candidateProfile.findUnique({ where: { userId: user.id }, include: { ...profileParts, documents: { where: { kind: "CV" }, orderBy: { createdAt: "desc" }, select: { id: true, filename: true } }, savedJobs: { where: { jobId: job.id } }, applications: { where: { jobId: job.id } } } }) : null;
  const applied = p?.applications[0];
  // Drafts and rejected posts are private; closed ones stay readable to people who applied.
  if (!live && !mine && !(applied && ["CLOSED", "EXPIRED", "PUBLISHED"].includes(job.status)) && !["CLOSED", "EXPIRED"].includes(job.status)) notFound();
  const open = p && live && (!applied || applied.withdrawnAt), applying = !!q.apply && open;
  if (p && live) await db.jobView.upsert({ where: { profileId_jobId: { profileId: p.id, jobId: job.id } }, create: { profileId: p.id, jobId: job.id, applyStartedAt: applying ? new Date() : null }, update: { viewedAt: new Date(), ...(applying ? { applyStartedAt: new Date() } : {}) } });
  const [match, ent, similar] = await Promise.all([p?.skills.length ? matchOne(p, job) : null, user && p ? entitlements({ userId: user.id }) : null, live ? similarJobs(job.id) : []]);
  const source = typeof q.source === "string" ? q.source : "search", pay = salaryText(job);
  const ld = live ? { "@context": "https://schema.org", "@type": "JobPosting", title: job.title, description: job.description, datePosted: job.publishedAt, validThrough: job.expiresAt, employmentType: { FULL_TIME: "FULL_TIME", PART_TIME: "PART_TIME", CONTRACT: "CONTRACTOR", INTERNSHIP: "INTERN", TEMPORARY: "TEMPORARY" }[job.employmentType], hiringOrganization: { "@type": "Organization", name: job.org.name }, jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: job.city, addressCountry: job.countryCode } }, url: `${appUrl()}/jobs/${job.slug}` } : null;
  const Block = ({ title, text }: { title: string; text: string }) => (text ? <section><h2 className="mb-2 text-xl font-semibold">{title}</h2><Lines text={text} /></section> : null);
  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      {ld && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />}
      <article className="min-w-0">
        <Link href="/jobs" className="text-sm text-muted-foreground hover:text-foreground">← All jobs</Link>
        <div className="mt-3 flex gap-4"><Logo org={job.org} size="size-14" /><div className="min-w-0"><div className="flex flex-wrap gap-2">{job.sponsoredUntil && job.sponsoredUntil > new Date() && <Tag tone="warn">Sponsored</Tag>}{job.isNgo && <Tag>NGO and development</Tag>}</div><h1 className="text-3xl font-semibold">{job.title}</h1><p className="mt-1 flex flex-wrap items-center gap-2 text-muted-foreground"><Link href={`/companies/${job.org.slug}`} className="link">{job.org.name}</Link>{job.org.verification === "VERIFIED" ? <Verified /> : <span className="text-xs">Not verified yet</span>}{job.client && <span className="text-sm">recruiting for a client{job.client.industry && ` in ${job.client.industry}`}</span>}</p></div></div>
        {!live && <Notice className="mt-4">{["DRAFT", "PENDING_REVIEW", "REJECTED"].includes(job.status) ? "Preview. Only your team and our moderators can see this job." : "This job is closed and no longer accepts applications."}</Notice>}
        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 border-y py-4 text-sm sm:grid-cols-3">
          {[["Location", [job.city, countryName(job.countryCode)].filter(Boolean).join(", ")], ["Arrangement", WORK_MODES[job.workMode]], ["Type", EMPLOYMENT_TYPES[job.employmentType]], ["Level", LEVELS[job.level]], ["Experience", job.minYears ? `${job.minYears}+ years` : ""], ["Education", job.educationLevel === "NONE" ? "" : EDUCATION[job.educationLevel]], ["Salary", pay], ["Languages", job.languages.join(", ")], ["Apply before", date(job.expiresAt)]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}
        </dl>
        <div className="mt-6 grid gap-7">
          <section className="space-y-3">{job.description.split(/\n{2,}/).map((x, i) => <p key={i} className="whitespace-pre-line">{x}</p>)}</section>
          <Block title="What you will do" text={job.responsibilities} /><Block title="What you need" text={job.qualifications} /><Block title="Helpful to have" text={job.preferred} />
          {job.skills.length > 0 && <section><h2 className="mb-2 text-xl font-semibold">Skills</h2><div className="flex flex-wrap gap-2">{job.skills.map((s) => <Tag key={s.id} tone={s.required ? "good" : "neutral"}>{s.name}{s.required ? "" : " (preferred)"}</Tag>)}</div></section>}
          {job.certifications.length > 0 && <Block title="Certifications" text={job.certifications.join("\n")} />}<Block title="How to apply" text={job.instructions} />
        </div>
        {similar.length > 0 && <section className="mt-10"><h2 className="mb-3 text-xl font-semibold">Similar jobs</h2><div className="grid gap-3">{similar.map((j) => <JobCard key={j.id} job={j} />)}</div></section>}
      </article>
      <aside className="grid h-fit gap-4 lg:sticky lg:top-6">
        {live && <Panel title={applying ? "Apply for this job" : undefined} id="apply">
          {!user ? <><p className="mb-3 text-sm text-muted-foreground">Create a free profile to apply and see how you match.</p><div className="grid gap-2"><Button asChild><Link href={`/register?next=${encodeURIComponent("/onboarding?as=candidate")}`}>Register to apply</Link></Button><Button asChild variant="outline"><Link href={`/login?next=/jobs/${slug}`}>Sign in</Link></Button></div></>
            : !p ? <p className="text-sm text-muted-foreground">Only job seeker accounts can apply.</p>
            : applied && !applied.withdrawnAt ? <><p className="mb-3 text-sm">You applied on {date(applied.appliedAt)}.</p><Button asChild variant="outline"><Link href={`/candidate/applications/${applied.id}`}>View application</Link></Button></>
            : !p.published ? <><p className="mb-3 text-sm">Finish and publish your profile before you apply.</p><Button asChild><Link href="/candidate/profile">Complete profile</Link></Button></>
            : applying ? <ApplyForm jobId={job.id} cvs={Object.fromEntries(p.documents.map((d) => [d.id, d.filename]))} premium={!!ent?.limits.advancedMatching} source={source} />
            : <div className="grid gap-2"><Button asChild className="h-10"><Link href={`/jobs/${slug}?apply=1&source=${encodeURIComponent(source)}#apply`}>Apply</Link></Button><ActionButton action={toggleSaved} values={{ jobId: job.id }} size="default">{p.savedJobs.length ? "Remove from saved" : "Save for later"}</ActionButton></div>}
        </Panel>}
        {match && <Panel title="How you match" action={<MatchBadge score={match.score} />}>
          {match.reasons.length > 0 && <ul className="mb-3 list-disc space-y-1 pl-5 text-sm">{match.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
          {match.missingRequirements.length > 0 && <><p className="text-sm font-medium">Not found in your profile</p><ul className="mb-3 list-disc space-y-1 pl-5 text-sm text-muted-foreground">{match.missingRequirements.map((r) => <li key={r}>{r}</li>)}</ul></>}
          {ent?.limits.advancedMatching ? <Factors match={match} /> : <p className="text-sm text-muted-foreground">Premium shows the full breakdown by criterion. <Link href="/candidate/billing" className="link">See Premium</Link></p>}
          <p className="mt-4 text-xs text-muted-foreground">This score is a rule-based guide from your profile. It never decides an application, and you can apply at any score.</p>
        </Panel>}
        <div className="flex gap-3 rounded-lg bg-sun-soft p-4 text-sm text-sun-ink"><ShieldAlert className="size-5 shrink-0" aria-hidden /><p>{FEE_WARNING} <Link href="/safety" className="underline">Learn more</Link></p></div>
        {user && !mine && <ReportForm target="JOB" targetId={job.id} label="Report this job" />}
      </aside>
    </div>
  );
}
