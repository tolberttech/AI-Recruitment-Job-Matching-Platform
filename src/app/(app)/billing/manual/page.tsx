import { notFound } from "next/navigation";
import { submitManualPayment } from "@/app/actions/account";
import { ActionForm, Input, Submit } from "@/components/form";
import { PageHeader, Panel } from "@/components/kit";
import { formatMoney } from "@/domain/billing";
import { db } from "@/server/db";
import { requireUser } from "@/server/guard";

export const metadata = { title: "Pay with mobile money" };
export default async function Page({ searchParams }: PageProps<"/billing/manual">) {
  const u = await requireUser(), { reference } = await searchParams;
  const p = typeof reference === "string" && (await db.payment.findFirst({ where: { reference, provider: "mobile_money", status: "PENDING", OR: [{ userId: u.id }, { orgId: { in: (await db.orgMember.findMany({ where: { userId: u.id } })).map((m) => m.orgId) } }] }, include: { plan: true } }));
  if (!p) notFound();
  return <><PageHeader title="Pay with mobile money" description={`${p.plan.name}, ${p.interval === "YEAR" ? "one year" : "one month"}`} /><Panel className="max-w-xl"><p className="font-display text-2xl font-semibold">{formatMoney(p.amount, p.currency)}</p><p className="my-4 whitespace-pre-line">{process.env.MOBILE_MONEY_INSTRUCTIONS}</p><ActionForm action={submitManualPayment} className="grid gap-3"><input type="hidden" name="reference" value={p.reference} /><Input label="Transaction ID" name="txn" required hint="Copy it from the confirmation message on your phone. Never send us your PIN." /><Submit className="w-fit">I have paid</Submit></ActionForm></Panel></>;
}
