import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { MemberRole, Organization, User } from "@/generated/prisma/client";
import { auth } from "./auth";
import { entitlements, type Entitlements } from "./billing";
import { db } from "./db";
import { AppError, forbidden } from "./errors";

const RANK: Record<MemberRole, number> = { VIEWER: 0, RECRUITER: 1, ADMIN: 2, OWNER: 3 };
export interface OrgCtx { user: User; org: Organization; role: MemberRole; ent: Entitlements }

export const currentUser = cache(async (): Promise<User | null> => {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return null;
  // Read fresh so suspension and role changes apply immediately.
  const u = await db.user.findUnique({ where: { id: s.user.id } });
  return u?.status === "ACTIVE" ? u : null;
});

export async function requireUser() {
  return (await currentUser()) ?? redirect("/login");
}

export const homeFor = (u: Pick<User, "role">) => (u.role === "ADMIN" ? "/admin" : u.role === "EMPLOYER" ? "/employer" : u.role === "CANDIDATE" ? "/candidate" : "/onboarding");

export async function requireCandidate() {
  const user = await requireUser();
  if (user.role !== "CANDIDATE") redirect(homeFor(user));
  const profile = await db.candidateProfile.findUnique({ where: { userId: user.id } });
  if (!profile) redirect("/onboarding");
  return { user, profile };
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect(homeFor(user));
  return user;
}

export const loadOrg = cache(async (): Promise<OrgCtx> => {
  const user = await requireUser();
  if (user.role !== "EMPLOYER") redirect(homeFor(user));
  const m = await db.orgMember.findFirst({ where: { userId: user.id }, include: { org: true }, orderBy: { createdAt: "asc" } });
  if (!m) redirect("/onboarding");
  return { user, org: m.org, role: m.role, ent: await entitlements({ orgId: m.orgId }) };
});

/** Organisation context with a minimum role. Every employer query must filter by ctx.org.id. */
export async function requireOrg(min: MemberRole = "VIEWER"): Promise<OrgCtx> {
  const ctx = await loadOrg();
  if (ctx.org.status === "SUSPENDED" && min !== "VIEWER") throw forbidden("Your organisation is suspended. Contact support.");
  if (RANK[ctx.role] < RANK[min]) throw forbidden(`This needs the ${min.toLowerCase()} role in your organisation.`);
  return ctx;
}
export const hasRole = (ctx: Pick<OrgCtx, "role">, min: MemberRole) => RANK[ctx.role] >= RANK[min];

/** Shows the 404 page when a service says the record does not exist or is not the caller's. */
export async function or404<T>(p: Promise<T>): Promise<T> {
  try { return await p; } catch (e) { if (e instanceof AppError && e.code === "not_found") notFound(); throw e; }
}
