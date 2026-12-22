import Link from "next/link";
import { Bars } from "@/components/charts";
import { AiInsights } from "@/components/employer-forms";
import { PageHeader, Panel, Stat, Stats, Table } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { localInsights, orgMetrics } from "@/server/analytics";
import { hasRole, requireOrg } from "@/server/guard";
import { cn } from "@/lib/utils";

export const metadata = { title: "Analytics" };
const SOURCE: Record<string, string> = { direct: "Direct", search: "Job search", invite: "Employer invite", assistant: "Career assistant", match: "Matched jobs", alert: "Job alert" };
export default async function Page({ searchParams }: PageProps<"/employer/analytics">) {
  const c = await requireOrg(), sp = await searchParams;
  const range = [30, 90, 365].find((d) => String(d) === sp.days) ?? 90, m = await orgMetrics(c.org.id, range), full = c.ent.limits.advancedAnalytics;
  const none = <span className="font-sans text-base font-normal text-muted-foreground">Not enough data</span>;
  const pct = (x: number | null) => (x === null ? none : `${Math.round(x * 100)}%`);
  return (
    <>
      <PageHeader title="Analytics" description="Counted from your own records. Nothing here is estimated unless it says so."><nav aria-label="Period" className="flex rounded-md border p-0.5 text-sm">{[[30, "30 days"], [90, "90 days"], [365, "1 year"]].map(([d, l]) => <Link key={d} href={`?days=${d}`} aria-current={d === range ? "page" : undefined} className={cn("rounded px-3 py-1", d === range && "bg-accent font-medium")}>{l}</Link>)}</nav>{full && hasRole(c, "RECRUITER") && <Button asChild variant="outline" size="sm"><a href="/api/reports/applications">Export CSV</a></Button>}</PageHeader>
      <div className="grid gap-6">
        <Stats><Stat label="Applications" value={m.applications} /><Stat label="Reached interview" value={m.interviewed} /><Stat label="Hired" value={m.hired} /><Stat label="Active jobs" value={m.active} note={`${m.jobs} in total`} /></Stats>
        <Panel title="Applications each week" description="By week starting Monday"><Bars rows={m.weekly.map((w) => ({ name: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(w.week)), count: w.count }))} unit="applications" layout="columns" label="Applications each week" /></Panel>
        {full ? <>
          <div className="grid items-start gap-6 lg:grid-cols-2"><Panel title="How far applications got" description="Everyone who reached each stage"><Bars rows={m.funnel.map((f) => ({ name: f.stage, count: f.count }))} unit="applications" label="Applications reaching each stage" /></Panel><Panel title="Where applicants came from">{m.sources.length ? <Bars rows={m.sources.slice(0, 7).map((s) => ({ ...s, name: SOURCE[s.name] ?? s.name }))} unit="applications" label="Applications by source" /> : <p className="text-sm text-muted-foreground">No applications in this period.</p>}</Panel></div>
          <Stats><Stat label="Interview to hire" value={pct(m.interviewConversion)} /><Stat label="Median days to hire" value={m.medianDaysToHire ?? none} /><Stat label="Application completion" value={pct(m.completionRate)} note="Of people who opened the form" /><Stat label="Talent pool" value={m.pool} /></Stats>
          <div className="grid items-start gap-6 lg:grid-cols-2"><Panel title="Recruiter activity" description="Stage changes made">{m.activity.length ? <Table head={["Name", "Changes"]}>{m.activity.map((a) => <tr key={a.name}><td>{a.name}</td><td className="tabular-nums">{a.count}</td></tr>)}</Table> : <p className="text-sm text-muted-foreground">No stage changes in this period.</p>}</Panel>
            <Panel title="Match estimate and suggestions" description="Estimates and advice, not measured results"><p className="mb-4 text-sm"><strong>{m.strongMatches}</strong> of {m.applications} applicants match their job at 60% or more by the scoring rules.</p>{hasRole(c, "RECRUITER") ? <AiInsights key={range} days={range} initial={localInsights(m)} /> : <ul className="list-disc pl-5 text-sm">{localInsights(m).map((x) => <li key={x}>{x}</li>)}</ul>}</Panel></div>
        </> : <Panel title="More with Professional"><p className="text-sm">See the full funnel, sources, time to hire, recruiter activity and exports. <Link href="/employer/billing" className="link">See plans</Link></p></Panel>}
      </div>
    </>
  );
}
