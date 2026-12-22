import { nextPeriod, parseLimits, within, type Limits } from "@/domain/billing";
import type { BillingInterval, Payment, SubscriptionStatus } from "@/generated/prisma/client";
import { db, type Tx } from "./db";
import { AppError } from "./errors";
import { notify, orgRecipients } from "./notify";
import { gatewaysFor, getGateway, type Verified } from "./payments";

export type Subject = { userId: string } | { orgId: string };
export const subjectKey = (s: Subject) => ("orgId" in s ? `org:${s.orgId}` : `user:${s.userId}`);
export const period = (d = new Date()) => d.toISOString().slice(0, 7);
const where = (s: Subject) => ("orgId" in s ? { orgId: s.orgId } : { userId: s.userId });

export interface Entitlements { planCode: string | null; planName: string; status: SubscriptionStatus | "NONE"; interval: BillingInterval; endsAt: Date | null; active: boolean; limits: Limits }

export const FREE_PLAN = "seeker-free";

/** What a candidate or organisation may do now. Expiry is evaluated on read, so a late cron never grants access. */
export async function entitlements(s: Subject): Promise<Entitlements> {
  const sub = await db.subscription.findUnique({ where: where(s) as { userId: string }, include: { plan: true } });
  if (sub && sub.status !== "EXPIRED" && sub.currentPeriodEnd > new Date())
    return { planCode: sub.planCode, planName: sub.plan.name, status: sub.status, interval: sub.interval, endsAt: sub.currentPeriodEnd, active: true, limits: parseLimits(sub.plan.limits, sub.limitsOverride) };
  const free = "userId" in s ? await db.plan.findUnique({ where: { code: FREE_PLAN } }) : null;
  return { planCode: free?.code ?? null, planName: free?.name ?? "No active plan", status: sub ? "EXPIRED" : "NONE", interval: "MONTH", endsAt: sub?.currentPeriodEnd ?? null, active: !!free, limits: parseLimits(free?.limits ?? {}) };
}

type BoolLimit = { [K in keyof Limits]: Limits[K] extends boolean ? K : never }[keyof Limits];
export function requireFeature(ent: Entitlements, key: BoolLimit, name: string) {
  if (!ent.limits[key]) throw new AppError(ent.active ? `${name} is not included in the ${ent.planName} plan. Upgrade to use it.` : `Your plan has ended. Renew it to use ${name.toLowerCase()}.`, "limit");
}
export function requireWithin(ent: Entitlements, key: "activeJobs" | "seats" | "departments" | "clients", used: number, noun: string) {
  const max = ent.limits[key];
  if (!within(max, used)) throw new AppError(!ent.active ? "You have no active plan. Choose one under Billing to continue." : max === 0 ? `The ${ent.planName} plan does not include ${noun}. Upgrade to add them.` : `The ${ent.planName} plan allows ${max} ${noun}. Upgrade to add more.`, "limit");
}

export async function startTrial(orgId: string, planCode: string, days: number, tx: Tx = db) {
  if (days <= 0) return;
  await tx.subscription.create({ data: { orgId, planCode, status: "TRIALING", currentPeriodEnd: new Date(Date.now() + days * 86_400_000) } });
}

/** Price for a country: a local price when an administrator set one, otherwise USD. */
export async function quote(planCode: string, interval: BillingInterval, countryCode: string | null) {
  const plan = await db.plan.findUnique({ where: { code: planCode }, include: { prices: { where: { countryCode: countryCode ?? "" } } } });
  if (!plan?.active) throw new AppError("This plan is not available.");
  const p = plan.prices[0];
  const y = interval === "YEAR";
  return { plan, currency: p?.currency ?? "USD", amount: p ? (y ? p.yearly : p.monthly) : y ? plan.yearlyUsd : plan.monthlyUsd };
}

export async function startCheckout(o: { subject: Subject; payerLabel: string; email: string; countryCode: string | null; planCode: string; interval: BillingInterval; provider: string; returnPath: string }) {
  const { plan, currency, amount } = await quote(o.planCode, o.interval, o.countryCode);
  if (plan.customPriced || amount <= 0) throw new AppError("Contact us to arrange this plan.");
  const isOrg = "orgId" in o.subject;
  if (isOrg) {
    const org = await db.organization.findUniqueOrThrow({ where: { id: (o.subject as { orgId: string }).orgId } });
    if (plan.audience !== org.type) throw new AppError("This plan is for a different account type.");
  } else if (plan.audience !== "CANDIDATE") throw new AppError("This plan is for a different account type.");
  const allowed = await gatewaysFor(o.countryCode, currency);
  const gw = allowed.find((g) => g.id === o.provider);
  if (!gw) throw new AppError("That payment method is not available in your country.");
  const payment = await db.payment.create({
    data: { ...where(o.subject), payerLabel: o.payerLabel, planCode: plan.code, interval: o.interval, provider: gw.id, reference: `ata_${crypto.randomUUID().replace(/-/g, "")}`, amount, currency, countryCode: o.countryCode },
  });
  try {
    const c = await gw.checkout(payment, { email: o.email, planName: plan.name, returnPath: o.returnPath });
    if (c.externalId) await db.payment.update({ where: { id: payment.id }, data: { externalId: c.externalId } });
    return { url: c.url, reference: payment.reference };
  } catch (e) {
    await db.payment.update({ where: { id: payment.id }, data: { status: "FAILED", note: "Checkout could not be started" } });
    console.error(`[payments] ${gw.id}`, (e as Error).message);
    throw new AppError("The payment provider could not start the checkout. Try again or choose another method.");
  }
}

/** Asks the gateway for the truth and settles. Used by webhooks and the return page. */
export async function confirmPayment(reference: string): Promise<Payment | null> {
  const p = await db.payment.findUnique({ where: { reference } });
  if (!p || p.status === "SUCCEEDED") return p;
  const gw = getGateway(p.provider);
  if (!gw?.verify) return p;
  return settle(p, await gw.verify(p));
}

/** Idempotent: a payment activates a subscription at most once, and only for the exact amount quoted. */
export async function settle(p: Payment, v: Verified): Promise<Payment> {
  if (v.status === "pending") return p;
  if (v.status === "failed") return (await db.payment.updateManyAndReturn({ where: { id: p.id, status: { not: "SUCCEEDED" } }, data: { status: "FAILED" } }))[0] ?? p;
  if (v.currency !== p.currency || v.amount < p.amount) {
    console.error(`[payments] mismatch on ${p.reference}: expected ${p.amount} ${p.currency}, got ${v.amount} ${v.currency}`);
    return db.payment.update({ where: { id: p.id }, data: { note: "Amount or currency did not match. Needs review." } });
  }
  const done = await db.$transaction(async (tx) => {
    const [won] = await tx.payment.updateManyAndReturn({ where: { id: p.id, status: { not: "SUCCEEDED" } }, data: { status: "SUCCEEDED", paidAt: new Date(), externalId: v.externalId ?? p.externalId } });
    if (!won) return null;
    const s: Subject | null = p.orgId ? { orgId: p.orgId } : p.userId ? { userId: p.userId } : null;
    if (!s) return won;
    // Serialise renewals of one subscription.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${subjectKey(s)}))`;
    const plan = await tx.plan.findUniqueOrThrow({ where: { code: p.planCode } });
    const cur = await tx.subscription.findUnique({ where: where(s) as { userId: string }, include: { plan: true } });
    const next = nextPeriod({ now: new Date(), interval: p.interval, planCode: plan.code, newMonthlyUsd: plan.monthlyUsd, current: cur && { planCode: cur.planCode, end: cur.currentPeriodEnd, monthlyUsd: cur.plan.monthlyUsd, trial: cur.status === "TRIALING" || cur.status === "EXPIRED" } });
    const data = { planCode: plan.code, status: "ACTIVE" as const, interval: p.interval, currentPeriodStart: next.start, currentPeriodEnd: next.end, reminderSentAt: null };
    await tx.subscription.upsert({ where: where(s) as { userId: string }, create: { ...where(s), ...data }, update: data });
    return won;
  });
  if (!done) return (await db.payment.findUnique({ where: { id: p.id } }))!;
  const to = p.orgId ? await orgRecipients(p.orgId, ["OWNER", "ADMIN"]) : p.userId ? [p.userId] : [];
  await notify(to, { type: "billing", title: "Payment received", body: "Your subscription is active.", link: p.orgId ? "/employer/billing" : "/candidate/billing" });
  return done;
}

/** Stops renewal reminders; access continues to the end of the paid period. */
export async function cancelSubscription(s: Subject, resume = false) {
  const r = await db.subscription.updateMany({ where: { ...where(s), status: resume ? "CANCELLED" : { in: ["ACTIVE", "TRIALING"] }, currentPeriodEnd: { gt: new Date() } }, data: { status: resume ? "ACTIVE" : "CANCELLED" } });
  if (!r.count) throw new AppError("There is no active subscription to change.");
}
