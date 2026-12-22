import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { Factors, JobCard, MatchBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { DEFAULT_WEIGHTS, scoreMatch } from "@/domain/matching";
import { db } from "@/server/db";
import { searchJobs } from "@/server/jobs";
import { liveJob } from "@/server/matching";

export const dynamic = "force-dynamic";

/** The example is fictional and labelled so, but it is scored by the real matching engine. */
const example = () =>
  scoreMatch(
    { headline: "", summary: "", skills: ["KoboToolbox", "Data Analysis", "Report Writing", "Microsoft Excel"], experiences: [{ title: "Field Monitoring Officer", company: "", industry: "NGO and Development", description: "Designed surveys, trained enumerators and reported indicators to donors", start: new Date("2022-01-01"), end: new Date("2025-01-01") }], education: [{ level: "BACHELOR", label: "BSc Statistics" }], certifications: [], languages: ["English"], countryCode: "SL", city: "Bo", preferredCountries: ["SL"], preferredIndustries: [], employmentTypes: [], workModes: [], salaryMin: null, salaryCurrency: "USD" },
    { title: "Monitoring and Evaluation Officer", responsibilities: "Design surveys, train enumerators, analyse indicators and report results to donors each quarter", industry: "NGO and Development", requiredSkills: ["KoboToolbox", "Data Analysis", "Monitoring and Evaluation"], preferredSkills: ["Power BI"], minYears: 3, educationLevel: "BACHELOR", certifications: [], languages: ["English"], countryCode: "SL", city: "Freetown", workMode: "HYBRID", employmentType: "FULL_TIME", salaryMax: null, salaryCurrency: "USD" },
    { ...DEFAULT_WEIGHTS, certifications: 0, employment: 0, salary: 0, languages: 0 },
  );

export default async function Home() {
  const [{ jobs, total }, countries, live] = await Promise.all([searchJobs({ sort: "newest" }), db.country.findMany({ where: { active: true }, orderBy: { name: "asc" } }), db.job.groupBy({ by: ["countryCode"], where: liveJob(), _count: true })]);
  const m = example(), count = new Map(live.map((l) => [l.countryCode, l._count]));
  return (
    <>
      <section className="border-b bg-card">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:py-20">
          <div>
            <h1 className="text-4xl leading-[1.05] font-bold sm:text-5xl lg:text-6xl">Find work that fits what you can do</h1>
            <p className="mt-4 max-w-xl text-lg text-muted-foreground">Upload your CV and see which jobs match your skills and experience, and why. Employers across Africa see the same reasons when they read your application.</p>
            <form action="/jobs" className="mt-7 grid gap-2 sm:grid-cols-[1fr_11rem_auto]" role="search">
              <label className="relative"><span className="sr-only">Job title or skill</span><Search className="absolute top-3.5 left-3 size-4 text-muted-foreground" aria-hidden /><input name="q" placeholder="Job title or skill" className="field h-11 pl-9" /></label>
              <label><span className="sr-only">Country</span><select name="country" className="field h-11"><option value="">All countries</option>{countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
              <Button className="h-11 px-6">Search jobs</Button>
            </form>
            <p className="mt-4 text-sm text-muted-foreground">Hiring? <Link href="/register?as=employer" className="link">Post a job</Link> or <Link href="/register?as=agency" className="link">open an agency workspace</Link>.</p>
          </div>
          <figure className="rounded-xl border bg-background p-5 shadow-sm">
            <figcaption className="mb-4 flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs text-muted-foreground">Example match, fictional data</p><p className="font-display text-lg font-semibold">Monitoring and Evaluation Officer</p></div><MatchBadge score={m.score} /></figcaption>
            <Factors match={m} />
          </figure>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><h2 className="text-2xl font-semibold">{total ? "Latest jobs" : "Jobs will appear here"}</h2>{total > 0 && <Link href="/jobs" className="link inline-flex items-center gap-1 text-sm">See all {total} jobs <ArrowRight className="size-4" aria-hidden /></Link>}</div>
        {total ? <div className="grid gap-3 lg:grid-cols-2">{jobs.slice(0, 6).map((j) => <JobCard key={j.id} job={j} />)}</div> : <p className="text-muted-foreground">No employer has published a job yet. <Link href="/register" className="link">Create a profile</Link> and save a search to hear about the first ones.</p>}
        {live.length > 0 && <nav aria-label="Jobs by country" className="mt-6 flex flex-wrap gap-2">{countries.filter((c) => count.has(c.code)).map((c) => <Link key={c.code} href={`/jobs?country=${c.code}`} className="rounded-md border bg-card px-3 py-1.5 text-sm hover:border-primary">{c.name} <span className="text-muted-foreground tabular-nums">{count.get(c.code)}</span></Link>)}</nav>}
      </section>

      <section className="border-y bg-card">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-2">
          <div><h2 className="text-2xl font-semibold">For job seekers</h2><ul className="mt-4 grid gap-3 text-muted-foreground"><li>Your CV becomes a structured profile. You check every detail before it is saved.</li><li>You choose whether employers can find you, and whether they see your email, phone or salary.</li><li>Follow each application from received to decision, with interview invitations in one place.</li></ul><Button asChild className="mt-6"><Link href="/register?as=candidate">Create a free profile</Link></Button></div>
          <div><h2 className="text-2xl font-semibold">For employers and agencies</h2><ul className="mt-4 grid gap-3 text-muted-foreground"><li>Draft a clear job description, then edit and approve it before it goes live.</li><li>See how each applicant meets each requirement, with evidence from their CV.</li><li>Schedule interviews and score them with your own criteria. Your team makes every decision.</li></ul><div className="mt-6 flex flex-wrap gap-2"><Button asChild><Link href="/register?as=employer">Start a free trial</Link></Button><Button asChild variant="outline"><Link href="/pricing">See pricing</Link></Button></div></div>
        </div>
      </section>
    </>
  );
}
