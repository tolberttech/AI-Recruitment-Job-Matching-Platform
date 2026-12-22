import { audit } from "@/server/audit";
import { authorisedDocument } from "@/server/candidates";
import { currentUser } from "@/server/guard";
import { storage } from "@/server/storage";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  const doc = user && (await authorisedDocument(user, (await params).id));
  // Same answer for "missing" and "not yours".
  if (!doc) return new Response("Not found", { status: 404 });
  const data = await storage().get(doc.storageKey);
  if (user.role === "EMPLOYER") await audit(user, "document.viewed", doc.id);
  return new Response(new Uint8Array(data), { headers: { "Content-Type": doc.mime, "Content-Disposition": `attachment; filename="${doc.filename.replace(/["\\\r\n]/g, "")}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
