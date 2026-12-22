"use client";
import { useRouter } from "next/navigation";
import { createContext, useContext, useRef, useState, useSyncExternalStore, useTransition, type ComponentProps, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { FormState } from "@/server/action";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

export type Action = (prev: FormState, fd: FormData) => Promise<FormState>;
const Ctx = createContext<{ pending: boolean; errors: Record<string, string> }>({ pending: false, errors: {} });
const noop = () => () => {};
export const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);

/** Submits to a server action, keeps what the user typed when it fails, and announces the outcome. */
export function ActionForm({ action, children, className, reset, confirm, onResult, ...rest }: { action: Action; reset?: boolean; confirm?: string; onResult?: (s: FormState) => void } & Omit<ComponentProps<"form">, "action" | "onReset">) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<FormState>({});
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form
      {...rest} ref={ref} method="post" className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        start(async () => {
          let s: FormState;
          try { s = await action({}, fd); } catch { s = { ok: false, message: "We could not reach the server. Check your connection and try again." }; }
          setState(s);
          if (s.message) (s.ok ? toast.success : toast.error)(s.message);
          onResult?.(s);
          if (s.ok && reset) ref.current?.reset();
          if (s.redirect) {
            if (/^https?:/.test(s.redirect)) window.location.assign(s.redirect);
            else router.push(s.redirect);
          }
        });
      }}
    >
      <Ctx.Provider value={{ pending, errors: state.errors ?? {} }}>
        {children}
        {state.message && !state.ok && <p role="alert" className="mt-3 rounded-md bg-bad-soft px-3 py-2 text-sm text-bad-ink">{state.message}</p>}
      </Ctx.Provider>
    </form>
  );
}

export function Submit({ children, className, ...p }: ComponentProps<typeof Button>) {
  const { pending } = useContext(Ctx);
  // Disabled until hydrated so an early click cannot trigger a plain browser submit.
  const ready = useHydrated();
  return <Button type="submit" disabled={pending || !ready} className={className} {...p}>{pending && <Loader2 className="animate-spin" />}{children}</Button>;
}

export function Field({ label, name, hint, className, children, optional }: { label: string; name: string; hint?: ReactNode; className?: string; optional?: boolean; children?: ReactNode }) {
  const err = useContext(Ctx).errors[name];
  return (
    <div className={cn("grid min-w-0 content-start gap-1.5", className)}>
      <label htmlFor={name} className="text-sm font-medium">{label}{optional && <span className="font-normal text-muted-foreground"> (optional)</span>}</label>
      {children}
      {hint && <p id={`${name}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
      {err && <p id={`${name}-err`} className="text-xs font-medium text-destructive">{err}</p>}
    </div>
  );
}
type Base = { label: string; name: string; hint?: ReactNode; optional?: boolean; wrap?: string };
const useErr = (name: string) => { const e = useContext(Ctx).errors[name]; return { id: name, name, "aria-invalid": !!e || undefined, "aria-describedby": e ? `${name}-err` : undefined }; };

export function Input({ label, name, hint, optional, wrap, className, ...p }: Base & ComponentProps<"input">) {
  return <Field {...{ label, name, hint, optional }} className={wrap}><input {...p} {...useErr(name)} className={cn("field h-10", className)} /></Field>;
}
export function Textarea({ label, name, hint, optional, wrap, className, ...p }: Base & ComponentProps<"textarea">) {
  return <Field {...{ label, name, hint, optional }} className={wrap}><textarea rows={4} {...p} {...useErr(name)} className={cn("field", className)} /></Field>;
}
export type Options = Record<string, string> | readonly string[];
export const optionList = (o: Options) => (Array.isArray(o) ? (o as readonly string[]).map((x) => [x, x] as const) : Object.entries(o));
export function Select({ label, name, hint, optional, wrap, className, options, blank, ...p }: Base & { options: Options; blank?: string } & ComponentProps<"select">) {
  return (
    <Field {...{ label, name, hint, optional }} className={wrap}>
      <select {...p} {...useErr(name)} className={cn("field h-10", className)}>
        {blank !== undefined && <option value="">{blank}</option>}
        {optionList(options).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </Field>
  );
}
export function Check({ label, name, hint, ...p }: { label: ReactNode; name: string; hint?: ReactNode } & Omit<ComponentProps<"input">, "name">) {
  return (
    <label className="flex items-start gap-2.5 text-sm">
      <input type="checkbox" name={name} {...p} className="mt-0.5 size-4 shrink-0 accent-primary" />
      <span>{label}{hint && <span className="block text-xs text-muted-foreground">{hint}</span>}</span>
    </label>
  );
}
export function Checks({ label, name, options, selected = [] }: { label: string; name: string; options: Options; selected?: string[] }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">{optionList(options).map(([v, l]) => <Check key={v} name={name} value={v} label={l} defaultChecked={selected.includes(v)} />)}</div>
    </fieldset>
  );
}

/** One-button form for row actions. */
export function ActionButton({ action, values, children, confirm, onResult, ...p }: { action: Action; values: Record<string, string>; confirm?: string; onResult?: (s: FormState) => void } & Omit<ComponentProps<typeof Button>, "action" | "value">) {
  return (
    <ActionForm action={action} confirm={confirm} onResult={onResult} className="contents">
      {Object.entries(values).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Submit size="sm" variant="outline" {...p}>{children}</Submit>
    </ActionForm>
  );
}

/** A select that saves as soon as it changes. */
export function AutoSelect({ action, name, values, options, label, defaultValue }: { action: Action; name: string; values: Record<string, string>; options: Options; label: string; defaultValue: string }) {
  const ready = useHydrated();
  return (
    <ActionForm action={action} className="contents">
      {Object.entries(values).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <select key={defaultValue} aria-label={label} name={name} defaultValue={defaultValue} disabled={!ready} className="field h-8 w-auto max-w-full py-0 text-xs" onChange={(e) => e.currentTarget.form!.requestSubmit()}>
        {optionList(options).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </ActionForm>
  );
}
