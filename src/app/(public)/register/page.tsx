import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { safeNext } from "@/lib/next-path";
import { googleEnabled } from "@/server/auth";
import { currentUser, homeFor } from "@/server/guard";

export const metadata: Metadata = { title: "Register" };
export default async function Page({ searchParams }: PageProps<"/register">) {
  const q = await searchParams, u = await currentUser();
  if (u) redirect(homeFor(u));
  const as = ["candidate", "employer", "agency"].find((x) => x === q.as);
  return <AuthForm mode="register" next={safeNext(q.next) || (as ? `/onboarding?as=${as}` : "")} google={googleEnabled()} />;
}
