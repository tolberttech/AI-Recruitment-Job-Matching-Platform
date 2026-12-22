"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useState, type ReactNode } from "react";
import { BarChart3, Bell, Bookmark, Bot, Briefcase, Building2, CalendarDays, CreditCard, FileText, Flag, Handshake, LayoutDashboard, LifeBuoy, LogOut, Menu, Moon, ScrollText, Search, Settings, Sparkles, Sun, Tags, User, Users, Workflow } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { useHydrated } from "./form";
import { Button } from "./ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "./ui/sheet";

const NAV = {
  candidate: [["/candidate", "Dashboard", LayoutDashboard], ["/jobs", "Find jobs", Search], ["/candidate/matches", "Matched jobs", Sparkles], ["/candidate/applications", "Applications", Briefcase], ["/candidate/saved", "Saved and alerts", Bookmark], ["/candidate/profile", "Profile", User], ["/candidate/cv", "CV and documents", FileText], ["/candidate/assistant", "Career assistant", Bot], ["/candidate/billing", "Plan and billing", CreditCard]],
  employer: [["/employer", "Dashboard", LayoutDashboard], ["/employer/jobs", "Jobs", Briefcase], ["/employer/applications", "Applications", FileText], ["/employer/candidates", "Candidates", Users], ["/employer/interviews", "Interviews", CalendarDays], ["/employer/analytics", "Analytics", BarChart3], ["/employer/company", "Company", Building2], ["/employer/team", "Team", Users], ["/employer/pipeline", "Pipeline stages", Workflow], ["/employer/billing", "Plan and billing", CreditCard]],
  agency: [["/employer", "Dashboard", LayoutDashboard], ["/employer/clients", "Clients", Handshake], ["/employer/jobs", "Jobs", Briefcase], ["/employer/applications", "Applications", FileText], ["/employer/candidates", "Candidates", Users], ["/employer/interviews", "Interviews", CalendarDays], ["/employer/placements", "Placements", ScrollText], ["/employer/analytics", "Analytics", BarChart3], ["/employer/company", "Agency profile", Building2], ["/employer/team", "Team", Users], ["/employer/pipeline", "Pipeline stages", Workflow], ["/employer/billing", "Plan and billing", CreditCard]],
  admin: [["/admin", "Overview", LayoutDashboard], ["/admin/organizations", "Organisations", Building2], ["/admin/jobs", "Job moderation", Briefcase], ["/admin/reports", "Reports", Flag], ["/admin/users", "Users", Users], ["/admin/billing", "Billing", CreditCard], ["/admin/plans", "Plans and pricing", Tags], ["/admin/ai", "AI usage", Bot], ["/admin/support", "Support", LifeBuoy], ["/admin/audit", "Audit log", ScrollText], ["/admin/settings", "Settings", Settings]],
} as const;
export type NavKind = keyof typeof NAV;

export const Brand = () => (
  <Link href="/" className="inline-flex items-center gap-2 font-display text-lg font-semibold tracking-tight whitespace-nowrap max-[400px]:text-base">
    <svg viewBox="0 0 24 24" className="size-6" aria-hidden><rect x="1" y="14" width="5" height="9" rx="1.5" className="fill-primary/45" /><rect x="9.5" y="8" width="5" height="15" rx="1.5" className="fill-primary/75" /><rect x="18" y="1" width="5" height="22" rx="1.5" className="fill-sun" /></svg>
    AI Talent Africa
  </Link>
);

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const ready = useHydrated(), dark = ready && resolvedTheme === "dark";
  return <Button variant="ghost" size="icon" aria-label={dark ? "Use light mode" : "Use dark mode"} onClick={() => setTheme(dark ? "light" : "dark")}>{dark ? <Sun /> : <Moon />}</Button>;
}
export function SignOut() {
  const router = useRouter();
  return <button className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground" onClick={async () => { await authClient.signOut(); router.push("/"); router.refresh(); }}><LogOut className="size-4" aria-hidden />Sign out</button>;
}

function Item({ href, text, Icon, exact, onGo }: { href: string; text: string; Icon: typeof Bell; exact?: boolean; onGo?: () => void }) {
  const path = usePathname(), on = path === href || (!exact && path.startsWith(`${href}/`));
  return <Link href={href} onClick={onGo} aria-current={on ? "page" : undefined} className={cn("flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors", on ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground")}><Icon className="size-4 shrink-0" aria-hidden />{text}</Link>;
}
function Links({ kind, onGo }: { kind: NavKind; onGo?: () => void }) {
  const items = NAV[kind], root = items[0][0];
  return (
    <nav aria-label="Main" className="grid gap-0.5">
      {items.map(([href, text, Icon]) => <Item key={href} {...{ href, text, Icon, onGo }} exact={href === root} />)}
      <div className="my-2 border-t" />
      {kind !== "admin" && <Item href="/support" text="Support" Icon={LifeBuoy} onGo={onGo} />}
      <Item href="/settings" text="Account settings" Icon={Settings} onGo={onGo} />
      <SignOut />
    </nav>
  );
}

export function Shell({ kind, name, sub, unread, children }: { kind: NavKind; name: string; sub: string; unread: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="lg:grid lg:min-h-screen lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen overflow-y-auto border-r bg-card p-4 lg:block"><div className="mb-6 px-3"><Brand /></div><Links kind={kind} /></aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur sm:px-6">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild><Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu"><Menu /></Button></SheetTrigger>
            <SheetContent side="left" className="w-72 overflow-y-auto p-4" aria-describedby={undefined}><SheetTitle className="px-3"><Brand /></SheetTitle><Links kind={kind} onGo={() => setOpen(false)} /></SheetContent>
          </Sheet>
          <div className="min-w-0 flex-1 text-sm"><span className="block truncate font-medium">{name}</span><span className="block truncate text-xs text-muted-foreground">{sub}</span></div>
          <ThemeToggle />
          <Button asChild variant="ghost" size="icon" className="relative"><Link href="/notifications" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}><Bell />{unread > 0 && <span className="absolute top-0.5 right-0 grid h-4 min-w-4 place-items-center rounded-full bg-sun px-1 text-[10px] font-semibold text-black">{unread > 99 ? "99+" : unread}</span>}</Link></Button>
        </header>
        <main id="main" className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </div>
    </div>
  );
}
