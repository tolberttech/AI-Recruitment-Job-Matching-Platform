import { createHmac, timingSafeEqual } from "node:crypto";
import { minorUnits } from "@/domain/billing";
import type { Payment } from "@/generated/prisma/client";
import { db } from "../db";
import { appUrl } from "../env";

export interface Verified { status: "succeeded" | "pending" | "failed"; amount: number; currency: string; externalId?: string }
export interface Gateway {
  id: string;
  label: string;
  /** Currencies this integration charges in. Amounts are stored in minor units. */
  currencies: string[] | "any";
  configured(): boolean;
  checkout(p: Payment, o: { email: string; planName: string; returnPath: string }): Promise<{ url: string; externalId?: string }>;
  /** Server-to-server lookup. Absent for manual methods, which an administrator confirms. */
  verify?(p: Payment): Promise<Verified>;
  /** Returns the payment reference when the webhook is authentic. */
  webhook?(body: string, headers: Headers): string | null;
}

const returnUrl = (p: Payment) => `${appUrl()}/billing/return?reference=${p.reference}`;

async function call(url: string, init: RequestInit) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${new URL(url).host} responded ${r.status}: ${j?.message ?? j?.error?.message ?? ""}`);
  return j;
}
const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const parse = (s: string) => { try { return JSON.parse(s); } catch { return null; } };

const stripe: Gateway = {
  id: "stripe", label: "Card (Stripe)",
  currencies: ["USD", "EUR", "GBP", "NGN", "GHS", "KES", "ZAR", "XOF", "XAF"],
  configured: () => !!process.env.STRIPE_SECRET_KEY,
  async checkout(p, o) {
    const s = await call("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, "Idempotency-Key": p.reference },
      body: new URLSearchParams({
        mode: "payment", client_reference_id: p.reference, customer_email: o.email,
        "metadata[reference]": p.reference,
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": p.currency.toLowerCase(),
        "line_items[0][price_data][unit_amount]": String(p.amount),
        "line_items[0][price_data][product_data][name]": `AI Talent Africa: ${o.planName}`,
        success_url: returnUrl(p), cancel_url: `${appUrl()}${o.returnPath}`,
      }),
    });
    return { url: s.url, externalId: s.id };
  },
  async verify(p) {
    if (!p.externalId) return { status: "pending", amount: 0, currency: p.currency };
    const s = await call(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(p.externalId)}`, { headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` } });
    const ok = s.payment_status === "paid" && s.client_reference_id === p.reference;
    return { status: ok ? "succeeded" : s.status === "expired" ? "failed" : "pending", amount: s.amount_total ?? 0, currency: String(s.currency).toUpperCase() };
  },
  webhook(body, h) {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    const parts = (h.get("stripe-signature") ?? "").split(",").map((x) => x.split("="));
    const t = parts.find(([k]) => k === "t")?.[1];
    if (!secret || !t || Math.abs(Date.now() / 1000 - Number(t)) > 300) return null;
    const want = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
    if (!parts.some(([k, v]) => k === "v1" && safeEqual(v ?? "", want))) return null;
    return parse(body)?.data?.object?.client_reference_id ?? "";
  },
};

const paystack: Gateway = {
  id: "paystack", label: "Card, bank or mobile money (Paystack)",
  currencies: ["NGN", "GHS", "ZAR", "KES", "USD"],
  configured: () => !!process.env.PAYSTACK_SECRET_KEY,
  async checkout(p, o) {
    const r = await call("https://api.paystack.co/transaction/initialize", {
      method: "POST", headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email: o.email, amount: p.amount, currency: p.currency, reference: p.reference, callback_url: returnUrl(p) }),
    });
    return { url: r.data.authorization_url };
  },
  async verify(p) {
    const { data } = await call(`https://api.paystack.co/transaction/verify/${p.reference}`, { headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` } });
    return { status: data.status === "success" ? "succeeded" : ["failed", "reversed"].includes(data.status) ? "failed" : "pending", amount: data.amount, currency: data.currency, externalId: String(data.id) };
  },
  webhook(body, h) {
    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret || !safeEqual(h.get("x-paystack-signature") ?? "", createHmac("sha512", secret).update(body).digest("hex"))) return null;
    return parse(body)?.data?.reference ?? "";
  },
};

const flutterwave: Gateway = {
  id: "flutterwave", label: "Card, bank or mobile money (Flutterwave)",
  currencies: ["USD", "NGN", "GHS", "KES", "UGX", "TZS", "RWF", "ZAR", "ZMW", "XOF", "XAF"],
  configured: () => !!process.env.FLUTTERWAVE_SECRET_KEY,
  async checkout(p, o) {
    const r = await call("https://api.flutterwave.com/v3/payments", {
      method: "POST", headers: { Authorization: `Bearer ${process.env.FLUTTERWAVE_SECRET_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ tx_ref: p.reference, amount: p.amount / minorUnits(p.currency), currency: p.currency, redirect_url: returnUrl(p), customer: { email: o.email }, customizations: { title: `AI Talent Africa: ${o.planName}` } }),
    });
    return { url: r.data.link };
  },
  async verify(p) {
    const { data } = await call(`https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${p.reference}`, { headers: { Authorization: `Bearer ${process.env.FLUTTERWAVE_SECRET_KEY}` } });
    return { status: data.status === "successful" ? "succeeded" : data.status === "failed" ? "failed" : "pending", amount: Math.round(data.amount * minorUnits(data.currency)), currency: data.currency, externalId: String(data.id) };
  },
  webhook(body, h) {
    const hash = process.env.FLUTTERWAVE_WEBHOOK_HASH;
    if (!hash || !safeEqual(h.get("verif-hash") ?? "", hash)) return null;
    const b = parse(body);
    return b?.data?.tx_ref ?? b?.txRef ?? "";
  },
};

/** For countries no gateway covers: the customer sends money, an administrator matches the transaction ID. */
const mobileMoney: Gateway = {
  id: "mobile_money", label: "Mobile money (confirmed by our team)", currencies: "any",
  configured: () => !!process.env.MOBILE_MONEY_INSTRUCTIONS,
  checkout: async (p) => ({ url: `/billing/manual?reference=${p.reference}` }),
};

export const GATEWAYS = [stripe, paystack, flutterwave, mobileMoney];
export const getGateway = (id: string) => GATEWAYS.find((g) => g.id === id);

/** A method is offered only if it has keys, supports the currency, and an administrator enabled it for the country. */
export async function gatewaysFor(countryCode: string | null, currency: string) {
  const c = countryCode ? await db.country.findUnique({ where: { code: countryCode } }) : null;
  return GATEWAYS.filter((g) => g.configured() && c?.paymentProviders.includes(g.id) && (g.currencies === "any" || g.currencies.includes(currency)));
}
