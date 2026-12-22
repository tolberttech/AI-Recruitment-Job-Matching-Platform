import { z } from "zod";

const DAY = 86_400_000;

/** -1 means unlimited. */
export const limitsSchema = z.object({
  activeJobs: z.number().int().default(0),
  seats: z.number().int().default(1),
  departments: z.number().int().default(0),
  clients: z.number().int().default(0),
  aiCredits: z.number().int().default(0),
  candidateSearch: z.boolean().default(false),
  interviews: z.boolean().default(false),
  aiScreening: z.boolean().default(false),
  advancedMatching: z.boolean().default(false),
  advancedAnalytics: z.boolean().default(false),
  customStages: z.boolean().default(false),
  apiAccess: z.boolean().default(false),
  prioritySupport: z.boolean().default(false),
  premiumAlerts: z.boolean().default(false),
});
export type Limits = z.infer<typeof limitsSchema>;
export const parseLimits = (plan: unknown, override?: unknown): Limits => limitsSchema.parse({ ...(plan as object), ...((override as object) ?? {}) });
export const within = (limit: number, used: number) => limit === -1 || used < limit;

export function addPeriod(from: Date, interval: "MONTH" | "YEAR"): Date {
  const d = new Date(from);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + (interval === "YEAR" ? 12 : 1));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/**
 * Period a payment buys. Renewing the same plan extends it; moving to another
 * plan starts now and converts unused paid time into extra days at the new rate.
 */
export function nextPeriod(input: {
  now: Date; interval: "MONTH" | "YEAR"; planCode: string; newMonthlyUsd: number;
  current?: { planCode: string; end: Date; monthlyUsd: number; trial: boolean } | null;
}): { start: Date; end: Date; creditDays: number } {
  const { now, interval, current } = input;
  const live = current && current.end > now ? current : null;
  if (live && live.planCode === input.planCode && !live.trial) return { start: now, end: addPeriod(live.end, interval), creditDays: 0 };
  let creditDays = 0;
  if (live && !live.trial && input.newMonthlyUsd > 0) {
    const left = (live.end.getTime() - now.getTime()) / DAY;
    creditDays = Math.floor((left * live.monthlyUsd) / input.newMonthlyUsd);
  }
  return { start: now, end: new Date(addPeriod(now, interval).getTime() + creditDays * DAY), creditDays };
}

const ZERO_DECIMAL = new Set(["XOF", "XAF", "RWF", "UGX", "GNF"]);
export const minorUnits = (currency: string) => (ZERO_DECIMAL.has(currency) ? 1 : 100);
export function formatMoney(minor: number, currency: string): string {
  const v = minor / minorUnits(currency);
  return new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: "code", minimumFractionDigits: Number.isInteger(v) ? 0 : 2 }).format(v).replace(/\u00a0/g, " ");
}
