import { z } from "zod";
import { DEFAULT_WEIGHTS, weightsSchema, type Weights } from "@/domain/matching";
import { db } from "./db";

export const settingsSchema = z.object({
  /** Hold every job from an unverified employer for a moderator */
  reviewUnverifiedJobs: z.coerce.boolean().default(true),
  /** Risk score at which any job is held for a moderator */
  riskReviewThreshold: z.coerce.number().int().min(1).max(100).default(40),
  jobDurationDays: z.coerce.number().int().min(1).max(365).default(30),
  trialDays: z.coerce.number().int().min(0).max(90).default(14),
  /** Closed applications are deleted after this many days */
  retentionDays: z.coerce.number().int().min(30).max(3650).default(730),
  supportEmail: z.string().default(""),
});
export type Settings = z.infer<typeof settingsSchema>;

export async function getSettings(): Promise<Settings> {
  const row = await db.setting.findUnique({ where: { key: "platform" } });
  return settingsSchema.parse(row?.value ?? {});
}

export async function getDefaultWeights(): Promise<Weights> {
  const row = await db.setting.findUnique({ where: { key: "matchWeights" } });
  const p = weightsSchema.safeParse(row?.value);
  return p.success ? p.data : DEFAULT_WEIGHTS;
}
