import Link from "next/link";
import { readNotifications } from "@/app/actions/account";
import { ActionButton } from "@/components/form";
import { ago, Empty, PageHeader } from "@/components/kit";
import { db } from "@/server/db";
import { requireUser } from "@/server/guard";
import { cn } from "@/lib/utils";

export const metadata = { title: "Notifications" };
export default async function Page() {
  const u = await requireUser(), list = await db.notification.findMany({ where: { userId: u.id }, orderBy: { createdAt: "desc" }, take: 100 });
  return <><PageHeader title="Notifications">{list.some((n) => !n.readAt) && <ActionButton action={readNotifications} values={{}}>Mark all as read</ActionButton>}</PageHeader>{list.length ? <ul className="divide-y rounded-lg border bg-card">{list.map((n) => <li key={n.id} className={cn("relative px-4 py-3", !n.readAt && "bg-accent/50")}><p className="font-medium">{n.link ? <Link href={n.link} className="after:absolute after:inset-0 hover:underline">{n.title}</Link> : n.title}{!n.readAt && <span className="sr-only"> (unread)</span>}</p>{n.body && <p className="text-sm whitespace-pre-line text-muted-foreground [overflow-wrap:anywhere]">{n.body}</p>}<p className="mt-1 text-xs text-muted-foreground">{ago(n.createdAt)}</p></li>)}</ul> : <Empty title="Nothing yet">Updates about applications, interviews and jobs appear here.</Empty>}</>;
}
