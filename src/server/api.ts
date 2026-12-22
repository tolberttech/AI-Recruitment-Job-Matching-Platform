import { entitlements } from "./billing";
import { AppError } from "./errors";
import { orgFromApiKey } from "./orgs";
import { rateLimit } from "./ratelimit";

/** Shared handling for the public REST API: key, plan, rate limit and paging. */
export function apiRoute(handler: (orgId: string, page: { skip: number; take: number }, url: URL) => Promise<unknown>) {
  return async (req: Request) => {
    const key = await orgFromApiKey(req.headers.get("authorization"));
    if (!key) return Response.json({ error: "Invalid API key" }, { status: 401 });
    if (!(await entitlements({ orgId: key.orgId })).limits.apiAccess) return Response.json({ error: "Your plan does not include API access" }, { status: 403 });
    try { await rateLimit(`api:${key.id}`, 120, 60); } catch (e) { return Response.json({ error: (e as AppError).message }, { status: 429 }); }
    const url = new URL(req.url), take = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 50)), page = Math.max(1, Number(url.searchParams.get("page")) || 1);
    return Response.json({ data: await handler(key.orgId, { take, skip: (page - 1) * take }, url), page, limit: take });
  };
}
