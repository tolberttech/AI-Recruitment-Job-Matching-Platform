import Link from "next/link";
import { BadgeCheck, Building2, MapPin, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { EDUCATION, EMPLOYMENT_TYPES, LEVELS, WORK_MODES, label } from "@/domain/labels";
import type { MatchResult } from "@/domain/matching";
import type { JobCardData } from "@/server/jobs";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

export function PageHeader({ title, description, children, back }: { title: ReactNode; description?: ReactNode; children?: ReactNode; back?: [string, string] }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        {back && <Link href={back[0]} className="mb-1 inline-block text-sm text-muted-foreground hover:text-foreground">← {back[1]}</Link>}
        <h1 className="text-2xl font-semibold sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}
export function Panel({ title, description, children, className, action, id }: { title?: ReactNode; description?: ReactNode; children: ReactNode; className?: string; action?: ReactNode; id?: string }) {
  return (
    <section id={id} className={cn("min-w-0 rounded-lg border bg-card p-4 sm:p-5", className)}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>{title && <h2 className="text-lg font-semibold">{title}</h2>}{description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}</div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function Empty({ icon: Icon, title, children, href, cta }: { icon?: LucideIcon; title: string; children?: ReactNode; href?: string; cta?: string }) {
  return (
    <div className="grid justify-items-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center">
      {Icon && <Icon className="size-7 text-muted-foreground" aria-hidden />}
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-md text-sm text-muted-foreground">{children}</p>}
      {href && <Button asChild size="sm" className="mt-2"><Link href={href}>{cta}</Link></Button>}
    </div>
  );
}
export function Stat({ label: l, value, note, href }: { label: string; value: ReactNode; note?: ReactNode; href?: string }) {
  const body = <><p className="text-sm text-muted-foreground">{l}</p><p className="mt-1 font-display text-2xl font-semibold">{value}</p>{note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}</>;
  const c = "block min-w-0 rounded-lg border bg-card p-4";
  return href ? <Link href={href} className={cn(c, "transition-colors hover:border-primary")}>{body}</Link> : <div className={c}>{body}</div>;
}
export const Stats = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>;

const TONES = { neutral: "bg-secondary text-secondary-foreground", good: "bg-good-soft text-good-ink", warn: "bg-sun-soft text-sun-ink", bad: "bg-bad-soft text-bad-ink" };
export type Tone = keyof typeof TONES;
const GOOD = ["PUBLISHED", "VERIFIED", "ACTIVE", "CONFIRMED", "COMPLETED", "HIRED", "SELECTED", "OFFER_SENT", "SUCCEEDED", "PAID", "ANSWERED", "ACTIONED"], WARN = ["PENDING_REVIEW", "PENDING", "SCHEDULED", "TRIALING", "AWAITING_CONFIRMATION", "INVOICED", "OPEN", "EXPIRED", "CANCELLED", "INTERVIEW_SCHEDULED"], BAD = ["REJECTED", "SUSPENDED", "FAILED", "DECLINED"];
export const toneOf = (s: string): Tone => (GOOD.includes(s) ? "good" : WARN.includes(s) ? "warn" : BAD.includes(s) ? "bad" : "neutral");
export const Tag = ({ children, tone = "neutral", className }: { children: ReactNode; tone?: Tone; className?: string }) => <span className={cn("inline-flex w-fit items-center gap-1 rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap", TONES[tone], className)}>{children}</span>;
export const Status = ({ value, map }: { value: string; map?: Record<string, string> }) => <Tag tone={toneOf(value)}>{map ? label(map, value) : value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ")}</Tag>;
export const Verified = () => <span title="Company registration checked by AI Talent Africa" className="inline-flex items-center gap-1 text-xs font-medium text-good-ink"><BadgeCheck className="size-4" aria-hidden />Verified employer</span>;

export const Notice = ({ children, tone = "warn", className }: { children: ReactNode; tone?: Tone; className?: string }) => <div className={cn("rounded-md px-4 py-3 text-sm", TONES[tone], className)}>{children}</div>;
export const engineLabel = (e: string) => (e === "local" ? "Built-in engine" : `AI model: ${e.split(":").slice(1).join(":") || e}`);
export const EngineNote = ({ engine, note }: { engine: string; note?: string }) => <p className="text-xs text-muted-foreground">{engineLabel(engine)}. {note ?? "Check the result before you rely on it."}</p>;

export const Lines = ({ text, className }: { text: string; className?: string }) => {
  const l = text.split("\n").map((x) => x.replace(/^\s*[•*-]\s*/, "").trim()).filter(Boolean);
  return l.length > 1 ? <ul className={cn("list-disc space-y-1 pl-5", className)}>{l.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className={className}>{l[0]}</p>;
};
export const date = (d: Date | null | undefined) => (d ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d) : "");
export const monthYear = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).format(d) : "");
export function ago(d: Date) {
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  return days < 1 ? "Today" : days === 1 ? "Yesterday" : days < 30 ? `${days} days ago` : date(d);
}
export const salaryText = (j: { showSalary: boolean; salaryMin: number | null; salaryMax: number | null; salaryCurrency: string }) => {
  if (!j.showSalary || (!j.salaryMin && !j.salaryMax)) return null;
  const f = (n: number) => n.toLocaleString("en");
  return `${j.salaryCurrency} ${j.salaryMin && j.salaryMax && j.salaryMin !== j.salaryMax ? `${f(j.salaryMin)} to ${f(j.salaryMax)}` : f((j.salaryMin ?? j.salaryMax)!)} per month`;
};

/** Score with its band in words, so colour never carries the meaning alone. */
export function MatchBadge({ score, className }: { score: number; className?: string }) {
  const [band, tone] = score >= 80 ? (["Strong", "good"] as const) : score >= 60 ? (["Good", "good"] as const) : score >= 40 ? (["Partial", "warn"] as const) : (["Limited", "neutral"] as const);
  return <Tag tone={tone} className={cn("tabular-nums", className)}>{score}% · {band} match</Tag>;
}
export function Factors({ match, compact }: { match: Pick<MatchResult, "factors">; compact?: boolean }) {
  return (
    <ul className="grid gap-3">
      {match.factors.filter((f) => f.weight > 0).map((f) => (
        <li key={f.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm"><span className="font-medium">{f.label}</span><span className="text-xs text-muted-foreground tabular-nums">{f.score === null ? "Not scored" : `${Math.round(f.score * 100)}%`} · weight {f.weight}</span></div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>{f.score !== null && <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(2, f.score * 100)}%` }} />}</div>
          {!compact && (f.evidence.length > 0 || f.gaps.length > 0) && <p className="mt-1 text-xs text-muted-foreground">{f.evidence.slice(0, 4).join(". ")}{f.evidence.length > 0 && f.gaps.length > 0 && ". "}{f.gaps.slice(0, 3).join(". ")}</p>}
        </li>
      ))}
    </ul>
  );
}

export function JobCard({ job, match, action, footer }: { job: JobCardData; match?: MatchResult; action?: ReactNode; footer?: ReactNode }) {
  const pay = salaryText(job), sponsored = job.sponsoredUntil && job.sponsoredUntil > new Date();
  return (
    <article className="relative rounded-lg border bg-card p-4 transition-colors hover:border-primary/60 sm:p-5">
      <div className="flex items-start gap-3">
        <Logo org={job.org} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">{sponsored && <Tag tone="warn">Sponsored</Tag>}{job.isNgo && <Tag>NGO and development</Tag>}{match && <MatchBadge score={match.score} />}</div>
          <h3 className="mt-1 text-lg leading-snug font-semibold"><Link href={`/jobs/${job.slug}`} className="after:absolute after:inset-0 hover:text-primary">{job.title}</Link></h3>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">{job.client ? `${job.org.name}, for a client` : job.org.name}{job.org.verification === "VERIFIED" && <Verified />}</p>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"><span className="inline-flex items-center gap-1"><MapPin className="size-3.5 text-muted-foreground" aria-hidden />{[job.city, countryName(job.countryCode)].filter(Boolean).join(", ")}</span><span>{WORK_MODES[job.workMode]}</span><span>{EMPLOYMENT_TYPES[job.employmentType]}</span><span>{LEVELS[job.level]}</span></p>
          {pay && <p className="mt-1 text-sm font-medium">{pay}</p>}
          {match ? match.reasons[0] && <p className="mt-2 text-sm text-muted-foreground">{match.reasons[0]}</p> : job.skills.length > 0 && <p className="mt-2 text-sm text-muted-foreground">Skills: {job.skills.map((s) => s.name).join(", ")}</p>}
          {footer}
        </div>
        <div className="relative z-10 flex shrink-0 flex-col items-end gap-2">{action}<span className="text-xs text-muted-foreground max-sm:hidden">{job.publishedAt && ago(job.publishedAt)}</span></div>
      </div>
    </article>
  );
}
export const Logo = ({ org, size = "size-11" }: { org: { id: string; name: string; logoKey: string | null }; size?: string }) => (
  <div className={cn("grid shrink-0 place-items-center overflow-hidden rounded-md border bg-muted text-muted-foreground max-sm:size-9", size)}>
    {/* Logos come from a private store through an authorised route, so next/image cannot optimise them. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {org.logoKey ? <img src={`/api/logos/${org.id}`} alt="" className="size-full object-contain" /> : <Building2 className="size-5" aria-hidden />}
  </div>
);
const regions = new Intl.DisplayNames("en", { type: "region" });
export const countryName = (c: string | null | undefined) => { try { return c ? regions.of(c) ?? c : ""; } catch { return c ?? ""; } };

type Prof = { summary: string; skills: string[]; experiences: { id: string; title: string; company: string; location: string; startDate: Date | null; endDate: Date | null; current: boolean; description: string }[]; educations: { id: string; degree: string; institution: string; level: keyof typeof EDUCATION; startYear: number | null; endYear: number | null }[]; certifications: { id: string; name: string; issuer: string; year: number | null }[]; languages: { id: string; name: string; level: string }[]; projects: { id: string; name: string; url: string; description: string }[] };
export function ProfileView({ p }: { p: Prof }) {
  const H = ({ children }: { children: ReactNode }) => <h3 className="mb-2 font-semibold">{children}</h3>;
  return (
    <div className="grid gap-6 text-sm">
      {p.summary && <p>{p.summary}</p>}
      {p.skills.length > 0 && <div><H>Skills</H><div className="flex flex-wrap gap-1.5">{p.skills.map((s) => <Tag key={s}>{s}</Tag>)}</div></div>}
      {p.experiences.length > 0 && <div><H>Work history</H><ul className="grid gap-4">{p.experiences.map((e) => <li key={e.id}><p className="font-medium">{e.title}{e.company && `, ${e.company}`}</p><p className="text-muted-foreground">{e.startDate ? `${monthYear(e.startDate)} to ${e.current ? "present" : monthYear(e.endDate) || "not stated"}` : "Dates not stated"}{e.location && ` · ${e.location}`}</p>{e.description && <Lines text={e.description} className="mt-1" />}</li>)}</ul></div>}
      {p.educations.length > 0 && <div><H>Education</H><ul className="grid gap-2">{p.educations.map((e) => <li key={e.id}><p className="font-medium">{e.degree || label(EDUCATION, e.level)}</p><p className="text-muted-foreground">{[e.institution, [e.startYear, e.endYear].filter(Boolean).join(" to ")].filter(Boolean).join(" · ")}</p></li>)}</ul></div>}
      {p.certifications.length > 0 && <div><H>Certifications</H><ul>{p.certifications.map((c) => <li key={c.id}>{[c.name, c.issuer, c.year].filter(Boolean).join(" · ")}</li>)}</ul></div>}
      {p.languages.length > 0 && <div><H>Languages</H><p>{p.languages.map((l) => (l.level ? `${l.name} (${l.level})` : l.name)).join(", ")}</p></div>}
      {p.projects.length > 0 && <div><H>Projects</H><ul className="grid gap-2">{p.projects.map((x) => <li key={x.id}><p className="font-medium">{x.url ? <a href={x.url} rel="noreferrer nofollow" target="_blank" className="link">{x.name}</a> : x.name}</p>{x.description && <p>{x.description}</p>}</li>)}</ul></div>}
    </div>
  );
}
export const FEE_WARNING = "Never pay to apply, interview or be hired. Do not share bank, mobile money or card details with an employer you have not verified.";
export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return <div className="overflow-x-auto rounded-lg border bg-card"><table className="w-full text-left text-sm [&_td]:px-4 [&_td]:py-3 [&_td]:align-top [&_tbody_tr]:border-t [&_th]:px-4 [&_th]:py-2.5"><thead className="bg-muted text-xs text-muted-foreground"><tr>{head.map((h, i) => <th key={i} className="font-medium whitespace-nowrap">{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
export function Pager({ page, pages, params }: { page: number; pages: number; params: URLSearchParams }) {
  if (pages <= 1) return null;
  const href = (n: number) => { const p = new URLSearchParams(params); p.set("page", String(n)); return `?${p}`; };
  return <nav aria-label="Pages" className="mt-6 flex items-center justify-center gap-3 text-sm">{page > 1 && <Button asChild variant="outline" size="sm"><Link href={href(page - 1)}>Previous</Link></Button>}<span>Page {page} of {pages}</span>{page < pages && <Button asChild variant="outline" size="sm"><Link href={href(page + 1)}>Next</Link></Button>}</nav>;
}
