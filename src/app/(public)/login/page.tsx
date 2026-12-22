import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { safeNext } from "@/lib/next-path";
import { googleEnabled } from "@/server/auth";
import { currentUser, homeFor } from "@/server/guard";

export const metadata: Metadata = { title: "Sign in" };
export default async function Page({ searchParams }: PageProps<"/login">) {
  const q = await searchParams, u = await currentUser(), next = safeNext(q.next);
  if (u) redirect(next || homeFor(u));
  return <AuthForm mode="login" next={next} google={googleEnabled()} notice={q.reset ? "Password changed. Sign in with the new one." : undefined} />;
}
