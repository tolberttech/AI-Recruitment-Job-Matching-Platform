import { openTicket, replyTicket } from "@/app/actions/account";
import { ActionForm, Input, Submit, Textarea } from "@/components/form";
import { ago, PageHeader, Panel, Status } from "@/components/kit";
import { db } from "@/server/db";
import { requireUser } from "@/server/guard";

export const metadata = { title: "Support" };
export default async function Page() {
  const u = await requireUser(), list = await db.supportTicket.findMany({ where: { userId: u.id }, include: { messages: { orderBy: { createdAt: "asc" } } }, orderBy: { updatedAt: "desc" } });
  return (
    <><PageHeader title="Support" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Panel title="Write to us" className="h-fit"><ActionForm action={openTicket} reset className="grid gap-4"><Input label="Subject" name="subject" required maxLength={140} /><Textarea label="How can we help?" name="body" required rows={6} maxLength={5000} /><Submit className="w-fit">Send</Submit></ActionForm></Panel>
        <div className="grid h-fit gap-4">{list.length ? list.map((t) => <Panel key={t.id} title={t.subject} action={<Status value={t.status} />}><ol className="grid gap-3 text-sm">{t.messages.map((m) => <li key={m.id}><p className="text-xs text-muted-foreground">{m.staff ? "AI Talent Africa" : "You"} · {ago(m.createdAt)}</p><p className="whitespace-pre-line [overflow-wrap:anywhere]">{m.body}</p></li>)}</ol><ActionForm action={replyTicket} reset className="mt-4 flex gap-2"><input type="hidden" name="id" value={t.id} /><input name="body" aria-label="Reply" required minLength={10} className="field h-9" placeholder="Reply" /><Submit variant="outline">Reply</Submit></ActionForm></Panel>) : <p className="text-sm text-muted-foreground">Your conversations with us will appear here.</p>}</div>
      </div></>
  );
}
