import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/server/auth";
import { AppError } from "@/server/errors";
import { clientIp, rateLimit } from "@/server/ratelimit";

const h = toNextJsHandler(auth);
export const GET = h.GET;

/** Limits credential endpoints by address and by account before any password is checked. */
export async function POST(req: Request) {
  const path = new URL(req.url).pathname;
  try {
    if (/\/(sign-in|sign-up|forget-password|request-password-reset|reset-password|send-verification-email)/.test(path)) {
      await rateLimit(`auth:ip:${clientIp(req.headers)}`, Number(process.env.AUTH_IP_LIMIT || 40), 900);
      const body = await req.clone().json().catch(() => null);
      if (typeof body?.email === "string") await rateLimit(`auth:${path.split("/").slice(-1)}:${body.email.toLowerCase().slice(0, 200)}`, 10, 900);
    }
  } catch (e) {
    if (e instanceof AppError) return Response.json({ message: e.message }, { status: 429 });
    throw e;
  }
  return h.POST(req);
}
