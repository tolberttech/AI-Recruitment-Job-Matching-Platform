import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
export const metadata = { title: "Choose a new password" };
export default async function Page({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  if (typeof token !== "string") return <div className="mx-auto max-w-md px-4 py-16"><h1 className="text-3xl font-semibold">This link has expired</h1><p className="mt-3"><Link className="link" href="/forgot-password">Request a new reset link</Link></p></div>;
  return <AuthForm mode="reset" token={token} />;
}
