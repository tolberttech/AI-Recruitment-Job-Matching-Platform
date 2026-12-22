import { exportAccount } from "@/server/candidates";
import { currentUser } from "@/server/guard";

export async function GET() {
  const u = await currentUser();
  if (!u) return new Response("Sign in first", { status: 401 });
  return new Response(JSON.stringify(await exportAccount(u.id), null, 2), { headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="my-data.json"', "Cache-Control": "no-store" } });
}
