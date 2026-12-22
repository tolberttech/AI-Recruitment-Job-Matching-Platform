import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";
import { stageAction } from "@/app/actions/employer";
import { ActionButton, ActionForm, Input, Select, Submit } from "@/components/form";
import { Notice, PageHeader, Panel } from "@/components/kit";
import { STAGE_KINDS } from "@/domain/labels";
import { db } from "@/server/db";
import { hasRole, requireOrg } from "@/server/guard";

export const metadata = { title: "Pipeline stages" };
export default async function Page() {
  const c = await requireOrg(), can = hasRole(c, "ADMIN") && c.ent.limits.customStages;
  const stages = await db.pipelineStage.findMany({ where: { orgId: c.org.id }, include: { _count: { select: { applications: true } } }, orderBy: { position: "asc" } });
  return (
    <><PageHeader title="Pipeline stages" description="Rename, reorder or add stages. Each keeps a type, so your analytics stay correct." />
      {!can && <Notice className="mb-6">{c.ent.limits.customStages ? "Only owners and admins can change stages." : <>Custom stages are part of the Professional plan. <Link href="/employer/billing" className="underline">See plans</Link></>}</Notice>}
      <ol className="divide-y rounded-lg border bg-card">{stages.map((s, i) => <li key={s.id} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
        <div className="mr-auto min-w-48">{can ? <ActionForm key={s.name} action={stageAction} className="flex gap-2"><input type="hidden" name="do" value="rename" /><input type="hidden" name="id" value={s.id} /><input name="name" aria-label={`Name of stage ${i + 1}`} defaultValue={s.name} maxLength={40} className="field h-8 max-w-56" /><Submit size="sm" variant="ghost">Rename</Submit></ActionForm> : <span className="font-medium">{s.name}</span>}<p className="mt-1 text-xs text-muted-foreground">{STAGE_KINDS[s.kind] !== s.name && `Type: ${STAGE_KINDS[s.kind]} · `}{s._count.applications} application{s._count.applications === 1 ? "" : "s"} · {s.notifyCandidate ? "Candidate is told" : "Candidate is not told"}</p></div>
        {can && <><ActionButton action={stageAction} values={{ do: "notify", id: s.id }} size="xs">{s.notifyCandidate ? "Stop telling candidates" : "Tell candidates"}</ActionButton><ActionButton action={stageAction} values={{ do: "up", id: s.id }} size="icon-sm" variant="ghost" aria-label={`Move ${s.name} up`} className={i === 0 ? "invisible" : ""}><ArrowUp /></ActionButton><ActionButton action={stageAction} values={{ do: "down", id: s.id }} size="icon-sm" variant="ghost" aria-label={`Move ${s.name} down`} className={i === stages.length - 1 ? "invisible" : ""}><ArrowDown /></ActionButton><ActionButton action={stageAction} values={{ do: "remove", id: s.id }} size="xs" variant="ghost" confirm={`Remove ${s.name}?`}>Remove</ActionButton></>}
      </li>)}</ol>
      {can && <Panel title="Add a stage" className="mt-6"><ActionForm action={stageAction} reset className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"><input type="hidden" name="do" value="add" /><Input label="Name" name="name" required maxLength={40} /><Select label="Type" name="kind" options={Object.fromEntries(Object.entries(STAGE_KINDS).filter(([k]) => k !== "WITHDRAWN"))} defaultValue="ASSESSMENT" /><Submit className="h-10">Add stage</Submit></ActionForm></Panel>}</>
  );
}
