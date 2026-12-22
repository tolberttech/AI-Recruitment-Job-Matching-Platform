import { db } from "@/server/db";
import { storage } from "@/server/storage";

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
export async function GET(_: Request, { params }: { params: Promise<{ orgId: string }> }) {
  const o = await db.organization.findUnique({ where: { id: (await params).orgId }, select: { logoKey: true, status: true } });
  if (!o?.logoKey || o.status !== "ACTIVE") return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(await storage().get(o.logoKey)), { headers: { "Content-Type": MIME[o.logoKey.split(".").pop()!] ?? "application/octet-stream", "Cache-Control": "public, max-age=300" } });
}
