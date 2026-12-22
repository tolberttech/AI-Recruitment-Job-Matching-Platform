export const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

/** Fails at startup rather than running production with unsafe defaults. */
export function checkEnv() {
  if (process.env.NODE_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build") return;
  const missing = ["DATABASE_URL", "BETTER_AUTH_SECRET", "APP_URL", "CRON_SECRET"].filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  if (process.env.REQUIRE_EMAIL_VERIFICATION === "true" && !process.env.SMTP_URL) throw new Error("REQUIRE_EMAIL_VERIFICATION needs SMTP_URL");
  if (process.env.REQUIRE_EMAIL_VERIFICATION !== "true") console.warn("[env] REQUIRE_EMAIL_VERIFICATION is off: people can sign up with an address they do not own.");
  if (!process.env.SMTP_URL) console.warn("[env] SMTP_URL is not set: emails, including password resets, only go to this log.");
}
