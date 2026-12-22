import { toIcs } from "@/domain/calendar";
import { db } from "@/server/db";
import { currentUser } from "@/server/guard";
import { toEvent } from "@/server/interviews";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  const i = u && (await db.interview.findFirst({ where: { id: (await params).id, application: { OR: [{ profile: { userId: u.id } }, { job: { org: { members: { some: { userId: u.id } } } } }] } }, include: { application: { include: { job: true } } } }));
  if (!i) return new Response("Not found", { status: 404 });
  return new Response(toIcs(toEvent(i, i.application.job.title)), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="interview.ics"' } });
}
