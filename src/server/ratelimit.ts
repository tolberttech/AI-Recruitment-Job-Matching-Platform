import { db } from "./db";
import { AppError } from "./errors";

/** Fixed-window limiter in Postgres, so it holds across serverless instances. */
export async function rateLimit(key: string, limit: number, windowSec: number) {
  const [row] = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimitHit" ("key", "count", "expiresAt") VALUES (${key}, 1, now() + ${windowSec} * interval '1 second')
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimitHit"."expiresAt" < now() THEN 1 ELSE "RateLimitHit"."count" + 1 END,
      "expiresAt" = CASE WHEN "RateLimitHit"."expiresAt" < now() THEN EXCLUDED."expiresAt" ELSE "RateLimitHit"."expiresAt" END
    RETURNING "count"`;
  if (row.count > limit) throw new AppError("Too many attempts. Please wait a while and try again.", "rate");
}

export const clientIp = (h: Headers) => h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
