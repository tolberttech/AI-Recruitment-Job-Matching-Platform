import type { Action } from "./form";
import { ActionForm, Submit } from "./form";
import { cn } from "@/lib/utils";

export function Messages({ id, list, mine, action, closed }: { id: string; list: { id: string; body: string; createdAt: Date; fromEmployer: boolean; sender: { name: string } }[]; mine: "employer" | "candidate"; action: Action; closed?: boolean }) {
  return (
    <div className="grid gap-4">
      {list.length ? <ol className="grid gap-3">{list.map((m) => { const own = m.fromEmployer === (mine === "employer"); return <li key={m.id} className={cn("max-w-[85%] rounded-lg px-3 py-2 text-sm", own ? "ml-auto bg-accent" : "bg-muted")}><p className="text-xs text-muted-foreground">{m.sender.name} · {m.createdAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC</p><p className="whitespace-pre-line [overflow-wrap:anywhere]">{m.body}</p></li>; })}</ol> : <p className="text-sm text-muted-foreground">No messages yet.</p>}
      {!closed && <ActionForm action={action} reset className="grid gap-2"><input type="hidden" name="id" value={id} /><label className="sr-only" htmlFor="body">Message</label><textarea id="body" name="body" rows={3} required maxLength={4000} placeholder="Write a message" className="field" /><Submit className="w-fit">Send message</Submit></ActionForm>}
    </div>
  );
}
