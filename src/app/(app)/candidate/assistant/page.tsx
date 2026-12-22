import Link from "next/link";
import { ask, clearChat } from "@/app/actions/candidate";
import { ActionButton, ActionForm, Submit } from "@/components/form";
import { engineLabel, Notice, PageHeader } from "@/components/kit";
import { db } from "@/server/db";
import { requireCandidate } from "@/server/guard";
import { cn } from "@/lib/utils";

export const metadata = { title: "Career assistant" };
export const maxDuration = 120;
const IDEAS = ["Find jobs that match my qualifications", "What skills should I develop?", "How can I improve my CV?", "Prepare me for an interview", "Show me suitable remote jobs", "What is the status of my applications?"];
export default async function Page() {
  const { user } = await requireCandidate();
  const list = (await db.assistantMessage.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 40 })).reverse();
  const parsed = list.map((m) => { const x = m.content.match(/\n\[\[jobs:([^\]]+)\]\]$/); return { ...m, text: x ? m.content.slice(0, x.index) : m.content, ids: x?.[1].split(",") ?? [] }; });
  const jobs = new Map((await db.job.findMany({ where: { id: { in: parsed.flatMap((m) => m.ids) }, status: "PUBLISHED" }, select: { id: true, title: true, slug: true, org: { select: { name: true } } } })).map((j) => [j.id, j]));
  return (
    <>
      <PageHeader title="Career assistant" description="Answers come from your profile, your applications and the jobs open now. It cannot apply for you.">{list.length > 0 && <ActionButton action={clearChat} values={{}} confirm="Delete this conversation?">Delete conversation</ActionButton>}</PageHeader>
      <div className="mx-auto grid max-w-3xl gap-6">
        {parsed.length > 0 && <ol className="grid gap-4">{parsed.map((m) => <li key={m.id} className={cn("rounded-lg px-4 py-3", m.role === "user" ? "ml-auto max-w-[85%] bg-accent" : "border bg-card")}><p className="whitespace-pre-line [overflow-wrap:anywhere]">{m.text}</p>{m.ids.length > 0 && <ul className="mt-3 flex flex-wrap gap-2">{m.ids.map((id) => jobs.get(id)).filter((j) => !!j).map((j) => <li key={j.id}><Link href={`/jobs/${j.slug}?source=assistant`} className="inline-block rounded-md border px-3 py-1.5 text-sm hover:border-primary">{j.title}, {j.org.name}</Link></li>)}</ul>}{m.role === "assistant" && <p className="mt-2 text-xs text-muted-foreground">{engineLabel(m.engine)}</p>}</li>)}</ol>}
        <ActionForm action={ask} reset className="grid gap-2 rounded-lg border bg-card p-4"><label htmlFor="question" className="font-medium">Ask a question</label><textarea id="question" name="question" rows={3} required minLength={2} maxLength={1500} className="field" /><Submit className="w-fit">Ask</Submit></ActionForm>
        <div><p className="mb-2 text-sm text-muted-foreground">Try one of these</p><div className="flex flex-wrap gap-2">{IDEAS.map((q) => <ActionButton key={q} action={ask} values={{ question: q }}>{q}</ActionButton>)}</div></div>
        <Notice tone="neutral">Check advice before you act on it, and keep every claim in your CV and letters true.</Notice>
      </div>
    </>
  );
}
