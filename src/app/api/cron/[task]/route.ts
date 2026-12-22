import { timingSafeEqual } from "node:crypto";
import { tasks } from "@/server/cron";

export const maxDuration = 300;
export async function GET(req: Request, { params }: { params: Promise<{ task: string }> }) {
  const want = Buffer.from(`Bearer ${process.env.CRON_SECRET}`), got = Buffer.from(req.headers.get("authorization") ?? "");
  if (!process.env.CRON_SECRET || want.length !== got.length || !timingSafeEqual(want, got)) return new Response("Unauthorized", { status: 401 });
  const { task } = await params;
  const names = task === "all" ? (Object.keys(tasks) as (keyof typeof tasks)[]) : task in tasks ? [task as keyof typeof tasks] : [];
  if (!names.length) return new Response("Not found", { status: 404 });
  const out: Record<string, number | string> = {};
  for (const n of names) out[n] = await tasks[n]().catch((e) => { console.error(`[cron] ${n}`, e); return "failed"; });
  return Response.json(out, { status: Object.values(out).includes("failed") ? 500 : 200 });
}
