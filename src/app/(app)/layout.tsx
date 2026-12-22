import { redirect } from "next/navigation";
import { Shell, type NavKind } from "@/components/shell";
import { Notice } from "@/components/kit";
import { db } from "@/server/db";
import { loadOrg, requireUser } from "@/server/guard";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (!user.role) redirect("/onboarding");
  const unread = await db.notification.count({ where: { userId: user.id, readAt: null } });
  let kind: NavKind = user.role === "ADMIN" ? "admin" : "candidate", sub = user.role === "ADMIN" ? "Platform administration" : "Job seeker", notice = "";
  if (user.role === "EMPLOYER") {
    const c = await loadOrg();
    kind = c.org.type === "AGENCY" ? "agency" : "employer";
    sub = c.org.name;
    if (c.org.status === "SUSPENDED") notice = "Your organisation is suspended. Its jobs are hidden and you cannot make changes. Contact support to resolve this.";
    else if (!c.ent.active) notice = "Your plan has ended. You can read your existing data, and you can post jobs again once you choose a plan.";
  }
  return <Shell kind={kind} name={user.name} sub={sub} unread={unread}>{notice && <Notice tone="bad" className="mb-6">{notice}</Notice>}{children}</Shell>;
}
