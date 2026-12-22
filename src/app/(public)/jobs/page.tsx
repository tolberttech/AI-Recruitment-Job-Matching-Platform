import Link from "next/link";
import { SearchX } from "lucide-react";
import { saveSearch, toggleSaved } from "@/app/actions/candidate";
import { ActionButton, ActionForm, Submit } from "@/components/form";
import { Empty, JobCard, Pager } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { EDUCATION, EMPLOYMENT_TYPES, INDUSTRIES, LEVELS, WORK_MODES } from "@/domain/labels";
import { scoreMatch } from "@/domain/matching";
import { db } from "@/server/db";
import { currentUser } from "@/server/guard";
import { searchJobs, searchSchema } from "@/server/jobs";
import { profileParts, toMatchCandidate, toMatchJob, weightsFor } from "@/server/matching";
import { getDefaultWeights } from "@/server/settings";

export const metadata = { title: "Find jobs" };
const Pick = ({ name, title, options, value }: { name: string; title: string; options: Record<string, string>; value?: string[] }) => (
  <fieldset><legend className="mb-1.5 text-sm font-medium">{title}</legend><div className="grid gap-1.5">{Object.entries(options).map(([v, l]) => <label key={v} className="flex items-center gap-2 text-sm"><input type="checkbox" name={name} value={v} defaultChecked={value?.includes(v)} className="size-4 accent-primary" />{l}</label>)}</div></fieldset>
);
export default async function Page({ searchParams }: PageProps<"/jobs">) {
  const raw = await searchParams, s = searchSchema.parse(raw);
  const params = new URLSearchParams(Object.entries(raw).flatMap(([k, v]) => [v].flat().filter(Boolean).map((x) => [k, x!])));
  const [r, countries, cats, user] = await Promise.all([searchJobs(s), db.country.findMany({ where: { active: true }, orderBy: { name: "asc" } }), db.jobCategory.findMany({ where: { active: true }, orderBy: { name: "asc" } }), currentUser()]);
  const me = user?.role === "CANDIDATE" ? await db.candidateProfile.findUnique({ where: { userId: user.id }, include: { ...profileParts, savedJobs: { select: { jobId: true } } } }) : null;
  const saved = new Set(me?.savedJobs.map((x) => x.jobId));
  const score = me?.skills.length ? await (async () => {
    const [full, w] = await Promise.all([db.job.findMany({ where: { id: { in: r.jobs.map((j) => j.id) } }, include: { skills: true } }), getDefaultWeights()]);
    const c = toMatchCandidate(me);
    return new Map(full.map((j) => [j.id, scoreMatch(c, toMatchJob(j), weightsFor(j, w))]));
  })() : null;
  const sel = (name: string, title: string, options: Record<string, string>, blank: string, value?: string) => <label className="grid gap-1.5 text-sm font-medium">{title}<select name={name} defaultValue={value ?? ""} className="field h-10 font-normal"><option value="">{blank}</option>{Object.entries(options).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
  const self = (xs: readonly string[]) => Object.fromEntries(xs.map((x) => [x, x]));
  const active = [...params.keys()].filter((k) => !["q", "mode", "sort", "page"].includes(k)).length;
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="mb-5 text-3xl font-semibold">Find jobs</h1>
      <form className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto] lg:col-span-2">
          <label><span className="sr-only">Search</span><input name="q" defaultValue={s.q} placeholder="Job title, skill or company" className="field h-11" /></label>
          <label><span className="sr-only">Search type</span><select name="mode" defaultValue={s.mode} className="field h-11"><option value="keyword">Exact words</option><option value="semantic">Related jobs too</option></select></label>
          <Button className="h-11 px-6">Search</Button>
        </div>
        <details className="group h-fit rounded-lg border bg-card p-4 lg:[&>div]:grid" open={active > 0}>
          <summary className="font-medium lg:text-base">Filters{active > 0 && ` (${active})`}</summary>
          <div className="mt-4 grid gap-4">
            {sel("country", "Country", Object.fromEntries(countries.map((c) => [c.code, c.name])), "All countries", s.country?.[0])}
            <label className="grid gap-1.5 text-sm font-medium">City<input name="city" defaultValue={s.city} className="field h-10 font-normal" /></label>
            <Pick name="work" title="Work arrangement" options={WORK_MODES} value={s.work} />
            <Pick name="type" title="Employment type" options={EMPLOYMENT_TYPES} value={s.type} />
            <Pick name="level" title="Experience" options={LEVELS} value={s.level} />
            {sel("industry", "Industry", self(INDUSTRIES), "All industries", s.industry?.[0])}
            {sel("category", "Category", self(cats.map((c) => c.name)), "All categories", s.category?.[0])}
            {sel("education", "My education", EDUCATION, "Any", s.education)}
            <label className="grid gap-1.5 text-sm font-medium">Skills<input name="skills" defaultValue={s.skills?.join(", ")} placeholder="Excel, Payroll" className="field h-10 font-normal" /></label>
            <div className="grid grid-cols-[1fr_5rem] gap-2"><label className="grid gap-1.5 text-sm font-medium">Monthly pay from<input name="salaryMin" type="number" min={0} defaultValue={s.salaryMin || ""} className="field h-10 font-normal" /></label><label className="grid gap-1.5 text-sm font-medium">Currency<select name="currency" defaultValue={s.currency} className="field h-10 px-1 font-normal"><option value="">Any</option>{["USD", ...new Set(countries.map((c) => c.currency))].map((c) => <option key={c}>{c}</option>)}</select></label></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="ngo" value="true" defaultChecked={s.ngo} className="size-4 accent-primary" />NGO and development jobs only</label>
            <Button variant="outline">Apply filters</Button>
            <Link href="/jobs" className="link text-center text-sm">Clear all</Link>
          </div>
        </details>
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm"><p aria-live="polite">{r.total === 1 ? "1 job" : `${r.total} jobs`}</p><span className="flex gap-3 text-muted-foreground">Sort: {(["relevance", "newest"] as const).map((x) => { const p = new URLSearchParams(params); p.set("sort", x); p.delete("page"); return <Link key={x} href={`?${p}`} className={(s.sort ?? "relevance") === x ? "font-medium text-foreground" : "link"}>{x === "relevance" ? "Most relevant" : "Newest"}</Link>; })}</span></div>
          <div className="grid gap-3">{r.jobs.map((j) => <JobCard key={j.id} job={j} match={score?.get(j.id)} />)}</div>
          {!r.jobs.length && <Empty icon={SearchX} title="No jobs match these filters">Remove a filter, or switch to &quot;Related jobs too&quot;.</Empty>}
          <Pager page={r.page} pages={r.pages} params={params} />
        </div>
      </form>
      {me && (
        <div className="mt-8 grid gap-4 rounded-lg border bg-card p-4 lg:ml-[17.5rem]">
          <ActionForm action={saveSearch} reset className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="query" value={params.toString()} />
            <label className="grid flex-1 gap-1.5 text-sm font-medium">Get alerts for this search<input name="name" required minLength={2} maxLength={60} placeholder="Name, such as Finance jobs in Accra" className="field h-9 min-w-48 font-normal" /></label>
            <select name="frequency" aria-label="How often" className="field h-9 w-auto"><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option></select>
            <Submit>Save search</Submit>
          </ActionForm>
          {r.jobs.length > 0 && <details><summary className="text-sm font-medium">Save jobs from this page</summary><ul className="mt-2 grid gap-1.5">{r.jobs.map((j) => <li key={j.id} className="flex items-center justify-between gap-3 text-sm"><span className="truncate">{j.title}</span><ActionButton action={toggleSaved} values={{ jobId: j.id }} size="xs">{saved.has(j.id) ? "Remove" : "Save"}</ActionButton></li>)}</ul></details>}
        </div>
      )}
    </div>
  );
}
