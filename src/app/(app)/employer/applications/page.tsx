import Link from "next/link";
import { move } from "@/app/actions/employer";
import { BulkBar } from "@/components/employer-forms";
import { AutoSelect } from "@/components/form";
import { date, Empty, MatchBadge, PageHeader, Pager, Status, Table } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { hasRole, requireOrg } from "@/server/guard";
import { cn } from "@/lib/utils";

export const metadata = { title: "Applications" };
const SIZE = 50;
export default async function Page({ searchParams }: PageProps<"/employer/applications">) {
  const c = await requireOrg(), sp = await searchParams, s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const orgId = c.org.id, board = s("view") === "board", q = s("q").trim(), page = Math.max(1, Number(s("page")) || 1), min = Number(s("min")) || 0, edit = hasRole(c, "RECRUITER");
  const where: Prisma.ApplicationWhereInput = { job: { orgId, ...(s("job") ? { id: s("job") } : {}), ...(s("client") ? { clientId: s("client") } : {}) }, ...(s("stage") ? { stageId: s("stage") } : { withdrawnAt: null }), ...(min ? { matchScore: { gte: min } } : {}), ...(q ? { profile: { OR: [{ user: { name: { contains: q, mode: "insensitive" } } }, { headline: { contains: q, mode: "insensitive" } }, { skills: { some: { name: { contains: q, mode: "insensitive" } } } }] } } : {}) };
  const orderBy: Prisma.ApplicationOrderByWithRelationInput = s("sort") === "match" ? { matchScore: { sort: "desc", nulls: "last" } } : s("sort") === "oldest" ? { appliedAt: "asc" } : { appliedAt: "desc" };
  const [stages, jobs, total, apps] = await Promise.all([
    db.pipelineStage.findMany({ where: { orgId }, orderBy: { position: "asc" } }), db.job.findMany({ where: { orgId }, select: { id: true, title: true }, orderBy: { createdAt: "desc" } }), db.application.count({ where }),
    db.application.findMany({ where, orderBy, skip: board ? 0 : (page - 1) * SIZE, take: board ? 300 : SIZE, include: { stage: true, job: { select: { title: true, client: { select: { name: true } } } }, profile: { select: { headline: true, user: { select: { name: true } } } }, _count: { select: { messages: { where: { fromEmployer: false, readAt: null } } } } } }),
  ]);
  const params = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1] && e[0] !== "page"));
  const view = (v: string) => { const p = new URLSearchParams(params); p.set("view", v); return `?${p}`; };
  const movable = stages.filter((x) => x.kind !== "WITHDRAWN"), opts = Object.fromEntries(movable.map((x) => [x.id, x.name]));
  return (
    <>
      <PageHeader title="Applications" description={`${total} application${total === 1 ? "" : "s"}. Scores are a guide. Nobody is moved or rejected by a score.`}>
        <div className="flex rounded-md border p-0.5 text-sm">{[["list", "List"], ["board", "Board"]].map(([v, l]) => <Link key={v} href={view(v)} aria-current={(v === "board") === board ? "page" : undefined} className={cn("rounded px-3 py-1", (v === "board") === board && "bg-accent font-medium")}>{l}</Link>)}</div>
        {c.ent.limits.advancedAnalytics && edit && <Button asChild variant="outline" size="sm"><a href={`/api/reports/applications${s("job") ? `?job=${s("job")}` : s("client") ? `?client=${s("client")}` : ""}`}>Export CSV</a></Button>}
      </PageHeader>
      <form className="mb-4 grid gap-2 rounded-lg border bg-card p-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_11rem_8rem_9rem_auto]">
        {board && <input type="hidden" name="view" value="board" />}{s("client") && <input type="hidden" name="client" value={s("client")} />}
        <input name="q" type="search" defaultValue={q} aria-label="Search name, headline or skill" placeholder="Name, headline or skill" className="field h-9" />
        <select name="job" aria-label="Job" defaultValue={s("job")} className="field h-9 py-0"><option value="">All jobs</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}</select>
        <select name="stage" aria-label="Stage" defaultValue={s("stage")} className="field h-9 py-0"><option value="">All open stages</option>{stages.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <select name="min" aria-label="Minimum match" defaultValue={s("min")} className="field h-9 py-0"><option value="">Any match</option><option value="40">40% or more</option><option value="60">60% or more</option><option value="80">80% or more</option></select>
        <select name="sort" aria-label="Sort" defaultValue={s("sort")} className="field h-9 py-0"><option value="">Newest first</option><option value="oldest">Oldest first</option><option value="match">Best match</option></select>
        <Button type="submit" variant="outline">Apply</Button>
      </form>
      {!apps.length ? <Empty title={params.size ? "No applications match these filters" : "No applications yet"}>{params.size ? "Try removing a filter." : "Applications appear here as soon as candidates apply."}</Empty> : board ? (
        <>{total > apps.length && <p className="mb-2 text-sm text-muted-foreground">Showing the first {apps.length}. Filter by job to see the rest.</p>}
          <div className="flex gap-3 overflow-x-auto pb-4" role="region" aria-label="Pipeline board" tabIndex={0}>{(s("stage") ? stages.filter((x) => x.id === s("stage")) : movable).map((st) => { const col = apps.filter((a) => a.stageId === st.id); return (
            <section key={st.id} className="w-64 shrink-0 rounded-lg bg-muted p-2"><h2 className="flex justify-between px-1 py-1 font-sans text-sm font-semibold">{st.name}<span className="font-normal text-muted-foreground">{col.length}</span></h2><ul className="mt-1 grid gap-2">{col.map((a) => <li key={a.id} className="grid gap-1.5 rounded-md border bg-card p-3 text-sm"><Link href={`/employer/applications/${a.id}`} className="link">{a.profile.user.name}</Link><p className="text-xs text-muted-foreground">{a.job.title}</p>{a.matchScore !== null && <MatchBadge score={a.matchScore} />}{edit && !a.withdrawnAt && <AutoSelect action={move} name="stageId" values={{ id: a.id }} options={opts} defaultValue={a.stageId} label={`Stage for ${a.profile.user.name}`} />}</li>)}</ul></section>); })}</div></>
      ) : (() => {
        const table = <Table head={[...(edit ? [<span key="s" className="sr-only">Select</span>] : []), "Candidate", "Job", "Match", "Stage", "Applied"]}>{apps.map((a) => <tr key={a.id}>{edit && <td className="w-8"><input type="checkbox" name="ids" value={a.id} disabled={!!a.withdrawnAt} aria-label={`Select ${a.profile.user.name}`} className="size-4 accent-primary" /></td>}<td><Link href={`/employer/applications/${a.id}`} className="link">{a.profile.user.name}</Link><p className="text-muted-foreground">{a.profile.headline}{a._count.messages > 0 && ` · ${a._count.messages} new message${a._count.messages > 1 ? "s" : ""}`}</p></td><td>{a.job.title}{a.job.client && <p className="text-muted-foreground">{a.job.client.name}</p>}</td><td>{a.matchScore !== null && <MatchBadge score={a.matchScore} />}</td><td><Status value={a.stage.kind} map={{ [a.stage.kind]: a.stage.name }} /></td><td className="whitespace-nowrap">{date(a.appliedAt)}</td></tr>)}</Table>;
        return <>{edit ? <BulkBar stages={opts}>{table}</BulkBar> : table}<Pager page={page} pages={Math.ceil(total / SIZE)} params={params} /></>;
      })()}
    </>
  );
}
