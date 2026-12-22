import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { db } from "./db";
import { appUrl } from "./env";
import { sendMail } from "./notify";

export const googleEnabled = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export const auth = betterAuth({
  baseURL: appUrl(),
  secret: process.env.BETTER_AUTH_SECRET || (process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build" ? undefined : "development-secret-not-for-production-use"),
  database: prismaAdapter(db, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    requireEmailVerification: process.env.REQUIRE_EMAIL_VERIFICATION === "true",
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendMail({ to: user.email, subject: "Reset your password", text: `Hello ${user.name},\n\nOpen this link to choose a new password. It expires in one hour.\n${url}\n\nIf you did not ask for this, ignore this email.` });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendMail({ to: user.email, subject: "Confirm your email address", text: `Hello ${user.name},\n\nConfirm your address to finish setting up AI Talent Africa:\n${url}` });
    },
  },
  socialProviders: googleEnabled() ? { google: { clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET! } } : {},
  account: { accountLinking: { enabled: true, trustedProviders: ["google"] } },
  session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
  // Requests are limited in Postgres by the auth route, which also works across instances.
  rateLimit: { enabled: false },
  user: {
    additionalFields: {
      role: { type: "string", required: false, input: false },
      status: { type: "string", required: false, input: false },
      countryCode: { type: "string", required: false, input: false },
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const u = await db.user.findUnique({ where: { id: session.userId }, select: { status: true } });
          if (u?.status === "SUSPENDED") throw new APIError("FORBIDDEN", { message: "This account is suspended. Contact support." });
        },
      },
    },
  },
  plugins: [nextCookies()],
});
