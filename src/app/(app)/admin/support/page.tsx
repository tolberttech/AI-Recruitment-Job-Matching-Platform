import { ticketReply } from "@/app/actions/admin";
import { ActionButton, ActionForm, Submit } from "@/components/form";
import { ago, Empty, PageHeader, Panel, Status, Tag } from "@/components/kit";
import { db } from "@/server/db";
import { requireAdmin } from "@/server/guard";

export const metadata = { title: "Support" };
export default async function Page() {
  await requireAdmin();
  const list = await db.supportTicket.findMany({ where: { status: { not: "CLOSED" } }, include: { user: { select: { name: true, email: true } }, messages: { orderBy: { createdAt: "asc" } } }, orderBy: [{ status: "asc" }, { priority: "desc" }, { updatedAt: "asc" }], take: 100 });
  return <><PageHeader title="Support" />{list.length ? <div className="grid gap-4">{list.map((t) => <Panel key={t.id} title={t.subject} description={`${t.user.name} (${t.user.email})`} action={<div className="flex gap-2">{t.priority && <Tag tone="warn">Priority</Tag>}<Status value={t.status} /></div>}><ol className="mb-4 grid gap-3 text-sm">{t.messages.map((m) => <li key={m.id}><p className="text-xs text-muted-foreground">{m.staff ? "Support" : t.user.name} · {ago(m.createdAt)}</p><p className="whitespace-pre-line [overflow-wrap:anywhere]">{m.body}</p></li>)}</ol><ActionForm action={ticketReply} reset className="grid gap-2"><input type="hidden" name="id" value={t.id} /><textarea name="body" aria-label="Reply" rows={3} required className="field" /><Submit size="sm" className="w-fit">Send reply</Submit></ActionForm><div className="mt-2"><ActionButton action={ticketReply} values={{ id: t.id, do: "close" }} variant="ghost">Close ticket</ActionButton></div></Panel>)}</div> : <Empty title="No open tickets" />}</>;
}
