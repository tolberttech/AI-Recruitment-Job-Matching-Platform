import type { Action } from "./form";
import { ActionForm, Submit } from "./form";
import { Button } from "./ui/button";

/** A decision with a written reason, kept in the audit log. */
export function Decide({ action, id, name, yes, no, placeholder }: { action: Action; id: string; name: string; yes?: [string, string]; no?: [string, string]; placeholder: string }) {
  return <ActionForm action={action} className="flex flex-wrap gap-2"><input type="hidden" name="id" value={id} /><input name={name} aria-label={placeholder} placeholder={placeholder} maxLength={500} className="field h-8 min-w-48 flex-1 text-sm" />{yes && <Submit size="sm" name="do" value={yes[0]}>{yes[1]}</Submit>}{no && <Submit size="sm" variant="outline" name="do" value={no[0]}>{no[1]}</Submit>}</ActionForm>;
}
export function Filter({ q, name, value, options, placeholder }: { q: string; name: string; value: string; options: Record<string, string>; placeholder: string }) {
  return <form className="mb-4 flex flex-wrap gap-2"><input name="q" type="search" defaultValue={q} aria-label={placeholder} placeholder={placeholder} className="field h-9 w-full sm:w-72" /><select name={name} aria-label={`Filter by ${name}`} defaultValue={value} className="field h-9 w-auto py-0">{Object.entries(options).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><Button type="submit" variant="outline">Search</Button></form>;
}
export const pick = (sp: Record<string, string | string[] | undefined>, k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
export const paramsOf = (sp: Record<string, string | string[] | undefined>) => new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1] && e[0] !== "page"));
