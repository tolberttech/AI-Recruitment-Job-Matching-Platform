import Link from "next/link";
import { Empty, PageHeader, Status, Table } from "@/components/kit";
import { formatInZone } from "@/domain/calendar";
import { INTERVIEW_FORMATS, INTERVIEW_STATUS } from "@/domain/labels";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { requireOrg } from "@/server/guard";

export const metadata = { title: "Interviews" };
const include = { scorecards: { select: { reviewerId: true } }, application: { include: { job: { select: { title: true } }, profile: { select: { user: { select: { name: true } } } } } } } satisfies Prisma.InterviewInclude;
type Row = Prisma.InterviewGetPayload<{ include: typeof include }>;
const T = ({ rows, me, done }: { rows: Row[]; me: string; done?: boolean }) => <Table head={["When", "Candidate", "Format", "Status", ...(done ? ["Scorecards"] : [])]}>{rows.map((i) => <tr key={i.id}><td className="whitespace-nowrap"><Link href={`/employer/interviews/${i.id}`} className="link">{formatInZone(i.startsAt, i.timezone)}</Link></td><td>{i.application.profile.user.name}<p className="text-muted-foreground">{i.application.job.title}</p></td><td>{INTERVIEW_FORMATS[i.format]}</td><td><Status value={i.status} map={INTERVIEW_STATUS} /></td>{done && <td>{i.scorecards.length}{i.status !== "CANCELLED" && !i.scorecards.some((s) => s.reviewerId === me) && <span className="text-muted-foreground"> · yours missing</span>}</td>}</tr>)}</Table>;
export default async function Page() {
  const c = await requireOrg(), now = new Date();
  const list = await db.interview.findMany({ where: { application: { job: { orgId: c.org.id } } }, include, orderBy: { startsAt: "asc" } });
  const ahead = list.filter((i) => i.startsAt >= now && i.status !== "CANCELLED" && i.status !== "COMPLETED"), past = list.filter((i) => !ahead.includes(i)).reverse().slice(0, 100);
  return <><PageHeader title="Interviews" description="Schedule an interview from a candidate's application." />{!list.length ? <Empty title="No interviews yet" href="/employer/applications" cta="Go to applications" /> : <div className="grid gap-6"><section><h2 className="mb-3 text-lg font-semibold">Upcoming</h2>{ahead.length ? <T rows={ahead} me={c.user.id} /> : <p className="text-sm text-muted-foreground">Nothing booked.</p>}</section>{past.length > 0 && <section><h2 className="mb-3 text-lg font-semibold">Past and cancelled</h2><T rows={past} me={c.user.id} done /></section>}</div>}</>;
}
