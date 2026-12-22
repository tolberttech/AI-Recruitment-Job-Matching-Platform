import Link from "next/link";
import { countryName, Empty, PageHeader, Pager, Panel, Tag } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { EDUCATION } from "@/domain/labels";
import { candidateForOrg, searchCandidates } from "@/server/candidates";
import { db } from "@/server/db";
import { requireOrg } from "@/server/guard";

export const metadata = { title: "Candidates" };
export default async function Page({ searchParams }: PageProps<"/employer/candidates">) {
  const c = await requireOrg(), sp = await searchParams, s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).slice(0, 200) : "");
  if (!c.ent.limits.candidateSearch) return <><PageHeader title="Candidates" /><Empty title="Candidate search is part of the Professional plan" href="/employer/billing" cta="See plans">Search people who chose to be found, get suggestions for each job and invite them to apply.</Empty></>;
  const pool = s("view") === "pool";
  const [r, entries, countries] = await Promise.all([
    pool ? null : searchCandidates(c.org.id, { q: s("q"), country: s("country"), skills: s("skills").split(",").filter((x) => x.trim()), level: s("level"), page: Number(s("page")) || 1 }),
    db.talentPoolEntry.findMany({ where: { orgId: c.org.id }, include: { job: { select: { title: true } } }, orderBy: { createdAt: "desc" } }), db.country.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  // Someone who has since hidden their profile simply drops out of the list.
  const cards = r ? r.cards : (await Promise.all(entries.map((e) => candidateForOrg(c.org.id, e.profileId).catch(() => null)))).filter((x) => x !== null);
  const params = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1] && e[0] !== "page"));
  return (
    <>
      <PageHeader title="Candidates" description="People who chose to be found by employers. Names are shortened and contact details stay hidden until they apply."><Button asChild variant="outline" size="sm"><Link href={pool ? "/employer/candidates" : "/employer/candidates?view=pool"}>{pool ? "Search candidates" : `Talent pool (${entries.length})`}</Link></Button></PageHeader>
      {!pool && <form className="mb-4 grid gap-2 rounded-lg border bg-card p-3 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_11rem_12rem_auto]"><input name="q" type="search" defaultValue={s("q")} aria-label="Describe the person you need" placeholder="Describe the person you need" className="field h-9" /><input name="skills" defaultValue={s("skills")} aria-label="Must have skills, separated by commas" placeholder="Must have skills, comma separated" className="field h-9" /><select name="country" aria-label="Country" defaultValue={s("country")} className="field h-9 py-0"><option value="">Any country</option>{countries.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</select><select name="level" aria-label="Education" defaultValue={s("level")} className="field h-9 py-0"><option value="">Any education</option>{Object.entries(EDUCATION).slice(1).map(([k, l]) => <option key={k} value={k}>{l} or higher</option>)}</select><Button type="submit">Search</Button></form>}
      {r && <p className="mb-3 text-sm text-muted-foreground" role="status">{r.total} candidate{r.total === 1 ? "" : "s"}</p>}
      {cards.length ? <ul className="grid gap-3 md:grid-cols-2">{cards.map((x) => { const e = entries.find((y) => y.profileId === x.id); return <li key={x.id}><Panel className="relative h-full hover:border-primary/60"><h2 className="text-lg font-semibold"><Link href={`/employer/candidates/${x.id}`} className="after:absolute after:inset-0">{x.name}</Link></h2><p>{x.headline}</p><p className="text-sm text-muted-foreground">{[x.city, countryName(x.countryCode)].filter(Boolean).join(", ")}{x.salary && ` · ${x.salary}`}</p><div className="mt-3 flex flex-wrap gap-1.5">{x.skills.slice(0, 7).map((k) => <Tag key={k}>{k}</Tag>)}</div>{(e || x.applied) && <p className="mt-3 text-xs text-muted-foreground">{[x.applied && "Applied to you", e && "In your talent pool", e?.job && `For ${e.job.title}`, e?.invitedAt && "Invited"].filter(Boolean).join(" · ")}</p>}</Panel></li>; })}</ul> : <Empty title={pool ? "Your talent pool is empty" : "No candidates found"}>{pool ? "Add people from search or job suggestions." : "Use fewer filters or broader words."}</Empty>}
      {r && <Pager page={r.page} pages={r.pages} params={params} />}
    </>
  );
}
