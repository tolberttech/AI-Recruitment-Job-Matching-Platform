import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { confirmPayment } from "@/server/billing";
import { db } from "@/server/db";
import { requireUser } from "@/server/guard";

export const metadata = { title: "Payment" };
export default async function Page({ searchParams }: PageProps<"/billing/return">) {
  const u = await requireUser(), { reference } = await searchParams;
  const own = typeof reference === "string" && (await db.payment.findFirst({ where: { reference, OR: [{ userId: u.id }, { orgId: { in: (await db.orgMember.findMany({ where: { userId: u.id } })).map((m) => m.orgId) } }] } }));
  if (!own) notFound();
  const p = (await confirmPayment(own.reference).catch((e) => { console.error("[payments]", e); return own; })) ?? own;
  const [t, d] = p.status === "SUCCEEDED" ? ["Payment received", "Your plan is active."] : p.status === "FAILED" ? ["Payment did not go through", "You have not been charged by us. Try again or use another method."] : ["Payment is being confirmed", "This can take a few minutes. We will notify you as soon as your plan is active."];
  return <><PageHeader title={t} description={d} /><Button asChild><Link href={p.orgId ? "/employer/billing" : "/candidate/billing"}>Go to billing</Link></Button></>;
}
