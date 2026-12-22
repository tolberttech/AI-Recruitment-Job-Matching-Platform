"use client";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const text = { fill: "var(--muted-foreground)", fontSize: 12 };
type Row = { name: string; count: number };
function Tip({ active, payload, label, unit }: { active?: boolean; payload?: readonly { value?: unknown }[]; label?: unknown; unit: string }) {
  return active && payload?.length ? <div className="rounded-md border bg-popover px-3 py-2 text-sm shadow-sm"><p className="text-xs text-muted-foreground">{String(label)}</p><p className="font-medium tabular-nums">{Number(payload[0].value).toLocaleString("en")} {unit}</p></div> : null;
}
/** Single-series bars. The same numbers are always available as a table. */
export function Bars({ rows, unit, layout = "rows", label }: { rows: Row[]; unit: string; layout?: "rows" | "columns"; label: string }) {
  const horizontal = layout === "rows";
  return (
    <figure>
      <div role="img" aria-label={`${label}. The table below has the same figures.`} style={{ height: horizontal ? rows.length * 38 + 12 : 220 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout={horizontal ? "vertical" : "horizontal"} margin={{ top: horizontal ? 0 : 18, right: horizontal ? 36 : 4, left: 0, bottom: 0 }} accessibilityLayer>
            {!horizontal && <CartesianGrid vertical={false} stroke="var(--border)" />}
            {horizontal ? <><XAxis type="number" hide allowDecimals={false} /><YAxis type="category" dataKey="name" width={118} tick={text} axisLine={false} tickLine={false} /></> : <><XAxis dataKey="name" tick={text} axisLine={{ stroke: "var(--border)" }} tickLine={false} minTickGap={12} /><YAxis width={30} allowDecimals={false} tick={text} axisLine={false} tickLine={false} /></>}
            <Tooltip cursor={{ fill: "var(--muted)" }} content={(p) => <Tip active={p.active} payload={p.payload} label={p.label} unit={unit} />} />
            <Bar dataKey="count" fill="var(--primary)" maxBarSize={horizontal ? 18 : 24} radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} isAnimationActive={false}>{horizontal && <LabelList dataKey="count" position="right" style={{ fill: "var(--foreground)", fontSize: 12 }} />}</Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-sm"><summary className="text-xs text-muted-foreground">Show as table</summary><table className="mt-2 w-full max-w-sm text-left"><caption className="sr-only">{label}</caption><thead><tr className="text-xs text-muted-foreground"><th className="font-medium">Name</th><th className="text-right font-medium">Count</th></tr></thead><tbody>{rows.map((r) => <tr key={r.name} className="border-t"><td className="py-1">{r.name}</td><td className="py-1 text-right tabular-nums">{r.count}</td></tr>)}</tbody></table></details>
    </figure>
  );
}
