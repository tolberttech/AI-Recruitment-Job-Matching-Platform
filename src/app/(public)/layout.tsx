import Link from "next/link";
import { Brand, ThemeToggle } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { currentUser, homeFor } from "@/server/guard";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const links = [["/jobs", "Find jobs"], ["/pricing", "Pricing"], ["/safety", "Stay safe"]] as const;
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-2 px-4 py-3 sm:gap-x-6 sm:px-6">
          <Brand />
          <nav aria-label="Site" className="order-last flex w-full gap-5 text-sm sm:order-none sm:w-auto">{links.map(([h, t]) => <Link key={h} href={h} className="text-muted-foreground hover:text-foreground">{t}</Link>)}</nav>
          <div className="ml-auto flex items-center sm:gap-2">
            <ThemeToggle />
            {user ? <Button asChild size="sm"><Link href={homeFor(user)}>Dashboard</Link></Button> : <><Button asChild size="sm" variant="ghost"><Link href="/login">Sign in</Link></Button><Button asChild size="sm"><Link href="/register">Register</Link></Button></>}
          </div>
        </div>
      </header>
      <main id="main" className="flex-1">{children}</main>
      <footer className="border-t bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-4 px-4 py-6 text-sm text-muted-foreground sm:px-6">
          <p>AI Talent Africa. Job seekers never pay to apply.</p>
          <nav aria-label="Footer" className="flex flex-wrap gap-5">{[["/safety", "Stay safe"], ["/privacy", "Privacy"], ["/terms", "Terms"], ["/register?as=employer", "For employers"], ["/register?as=agency", "For agencies"]].map(([h, t]) => <Link key={h} href={h} className="hover:text-foreground">{t}</Link>)}</nav>
        </div>
      </footer>
    </div>
  );
}
