"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useHydrated } from "./form";
import { Button } from "./ui/button";

type Mode = "login" | "register" | "forgot" | "reset";
const COPY = { login: ["Sign in", "Sign in"], register: ["Create your account", "Create account"], forgot: ["Reset your password", "Send reset link"], reset: ["Choose a new password", "Save password"] } as const;

export function AuthForm({ mode, next = "", google, token, notice }: { mode: Mode; next?: string; google?: boolean; token?: string; notice?: string }) {
  const router = useRouter(), ready = useHydrated();
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [done, setDone] = useState("");
  const target = next || "/onboarding";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true); setError("");
    const r = await (mode === "login" ? authClient.signIn.email({ email: f.email, password: f.password })
      : mode === "register" ? authClient.signUp.email({ name: f.name.trim(), email: f.email, password: f.password, callbackURL: target })
      : mode === "forgot" ? authClient.requestPasswordReset({ email: f.email, redirectTo: "/reset-password" })
      : authClient.resetPassword({ newPassword: f.password, token: token! })).catch(() => ({ data: null, error: { message: "We could not reach the server. Try again." } }));
    if (r.error) { setBusy(false); return setError(r.error.message || "That did not work. Check your details and try again."); }
    if (mode === "forgot") { setBusy(false); return setDone("If an account uses that address, we have sent it a reset link."); }
    if (mode === "register" && !(r.data as { token?: string | null })?.token) { setBusy(false); return setDone("Check your email and open the confirmation link to continue."); }
    router.push(mode === "reset" ? "/login?reset=1" : target);
    router.refresh();
  }
  const input = (id: string, label: string, p: React.ComponentProps<"input">, hint?: string) => <div className="grid gap-1.5"><label htmlFor={id} className="text-sm font-medium">{label}</label><input id={id} name={id} required className="field h-10" aria-describedby={hint ? `${id}-hint` : undefined} {...p} />{hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}</div>;
  return (
    <div className="mx-auto w-full max-w-md px-4 py-12 sm:py-16">
      <h1 className="text-3xl font-semibold">{COPY[mode][0]}</h1>
      {notice && <p className="mt-3 rounded-md bg-good-soft px-3 py-2 text-sm text-good-ink">{notice}</p>}
      {done ? <p role="status" className="mt-6 rounded-md bg-good-soft px-4 py-3 text-good-ink">{done}</p> : (
        <div className="mt-6 grid gap-4 rounded-lg border bg-card p-5">
          {google && (mode === "login" || mode === "register") && <><Button variant="outline" disabled={!ready} onClick={() => authClient.signIn.social({ provider: "google", callbackURL: target })}>Continue with Google</Button><p className="text-center text-xs text-muted-foreground">or use your email</p></>}
          <form method="post" onSubmit={submit} className="grid gap-4">
            {mode === "register" && input("name", "Full name", { autoComplete: "name", minLength: 2, maxLength: 100 })}
            {mode !== "reset" && input("email", "Email address", { type: "email", autoComplete: "email" })}
            {mode !== "forgot" && input("password", mode === "reset" ? "New password" : "Password", { type: "password", autoComplete: mode === "login" ? "current-password" : "new-password", minLength: mode === "login" ? 1 : 10, maxLength: 128 }, mode === "login" ? undefined : "At least 10 characters")}
            {error && <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-sm text-bad-ink">{error}</p>}
            <Button type="submit" disabled={busy || !ready} className="h-10">{busy && <Loader2 className="animate-spin" />}{COPY[mode][1]}</Button>
          </form>
          {mode === "register" && <p className="text-xs text-muted-foreground">By creating an account you accept the <Link href="/terms" className="link">terms</Link> and <Link href="/privacy" className="link">privacy notice</Link>.</p>}
        </div>
      )}
      <p className="mt-4 text-sm text-muted-foreground">
        {mode === "login" ? <>New here? <Link href={`/register${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="link">Create an account</Link> · <Link href="/forgot-password" className="link">Forgot password</Link></> : <>Already registered? <Link href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="link">Sign in</Link></>}
      </p>
    </div>
  );
}
