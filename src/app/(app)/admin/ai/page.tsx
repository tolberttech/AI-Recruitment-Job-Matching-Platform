import { Bars } from "@/components/charts";
import { date, PageHeader, Panel, Stat, Stats, Table } from "@/components/kit";
import { aiProvider } from "@/server/ai/provider";
import { db } from "@/server/db";
import { requireAdmin } from "@/server/guard";

export const metadata = { title: "AI usage" };
const NAME: Record<string, string> = { cv_parse: "CV reading", cv_improve: "CV advice", job_description: "Job adverts", screening: "Screening", interview_kit: "Interview kits", cover_letter: "Cover letters", assistant: "Assistant", insights: "Insights" };
export default async function Page() {
  await requireAdmin();
  const since = new Date(), where = { createdAt: { gt: since } }, p = aiProvider(), cap = Number(process.env.AI_MONTHLY_BUDGET_USD || 0);
  since.setDate(since.getDate() - 30);
  const [sum, failed, by, errors] = await Promise.all([db.aiUsage.aggregate({ where, _count: true, _sum: { inputTokens: true, outputTokens: true, costMicroUsd: true }, _avg: { durationMs: true } }), db.aiUsage.count({ where: { ...where, ok: false } }), db.aiUsage.groupBy({ by: ["feature"], where, _count: true, _sum: { costMicroUsd: true, inputTokens: true, outputTokens: true } }), db.aiUsage.findMany({ where: { ok: false }, orderBy: { createdAt: "desc" }, take: 10 })]);
  const rows = by.sort((a, b) => b._count - a._count);
  return <><PageHeader title="AI usage" description={p ? `Connected: ${p.id}, ${p.model}` : "No outside provider is connected. Every AI feature runs on the built-in engine at no cost."} /><div className="grid gap-6"><Stats><Stat label="Calls, 30 days" value={sum._count} note={`${failed} failed`} /><Stat label="Estimated cost" value={`$${((sum._sum.costMicroUsd ?? 0) / 1e6).toFixed(2)}`} note={cap ? `Monthly budget $${cap}` : "No monthly budget set"} /><Stat label="Tokens" value={((sum._sum.inputTokens ?? 0) + (sum._sum.outputTokens ?? 0)).toLocaleString("en")} /><Stat label="Average time" value={sum._avg.durationMs ? `${(sum._avg.durationMs / 1000).toFixed(1)} s` : "No calls"} /></Stats>
    {rows.length > 0 && <div className="grid gap-6 lg:grid-cols-2"><Panel title="Calls by feature"><Bars rows={rows.map((r) => ({ name: NAME[r.feature] ?? r.feature, count: r._count }))} unit="calls" label="AI calls by feature" /></Panel><Panel title="Cost by feature"><Table head={["Feature", "Tokens", "Cost"]}>{rows.map((r) => <tr key={r.feature}><td>{NAME[r.feature] ?? r.feature}</td><td className="tabular-nums">{((r._sum.inputTokens ?? 0) + (r._sum.outputTokens ?? 0)).toLocaleString("en")}</td><td className="tabular-nums">${((r._sum.costMicroUsd ?? 0) / 1e6).toFixed(3)}</td></tr>)}</Table></Panel></div>}
    {errors.length > 0 && <Panel title="Latest failures" description="Users got the built-in engine's result instead."><ul className="text-sm">{errors.map((e) => <li key={e.id}>{date(e.createdAt)}: {NAME[e.feature] ?? e.feature}, {e.provider} {e.model}</li>)}</ul></Panel>}</div></>;
}
