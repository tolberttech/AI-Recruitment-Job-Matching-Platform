import Link from "next/link";
import { date, Empty, PageHeader, Status, Table } from "@/components/kit";
import { db } from "@/server/db";
import { requireCandidate } from "@/server/guard";

export const metadata = { title: "Applications" };
export default async function Page() {
  const { profile } = await requireCandidate();
  const apps = await db.application.findMany({ where: { profileId: profile.id }, include: { stage: true, job: { include: { org: { select: { name: true } } } }, _count: { select: { messages: { where: { fromEmployer: true, readAt: null } } } } }, orderBy: { appliedAt: "desc" } });
  return <><PageHeader title="Applications" />{apps.length ? <Table head={["Job", "Status", "Applied", "Last change"]}>{apps.map((a) => <tr key={a.id}><td><Link href={`/candidate/applications/${a.id}`} className="link">{a.job.title}</Link><p className="text-muted-foreground">{a.job.org.name}{a._count.messages > 0 && ` · ${a._count.messages} new message${a._count.messages > 1 ? "s" : ""}`}</p></td><td><Status value={a.stage.kind} map={{ [a.stage.kind]: a.stage.name }} /></td><td className="whitespace-nowrap">{date(a.appliedAt)}</td><td className="whitespace-nowrap">{date(a.stageSince)}</td></tr>)}</Table> : <Empty title="You have not applied yet" href="/jobs" cta="Find jobs">When you apply, you can follow each step here.</Empty>}</>;
}
