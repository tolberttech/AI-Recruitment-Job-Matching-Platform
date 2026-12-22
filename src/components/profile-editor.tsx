"use client";
import { useId, useState, type ReactNode } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { saveProfileAction } from "@/app/actions/candidate";
import { EDUCATION, INDUSTRIES } from "@/domain/labels";
import type { ProfileInput } from "@/server/candidates";
import { ActionForm, Submit } from "./form";
import { Button } from "./ui/button";

type Lists = "experiences" | "education" | "certifications" | "languages" | "projects";
function L({ label, children, wide }: { label: string; children: (id: string) => ReactNode; wide?: boolean }) {
  const id = useId();
  return <div className={wide ? "grid gap-1 sm:col-span-2" : "grid content-start gap-1"}><label htmlFor={id} className="text-xs font-medium text-muted-foreground">{label}</label>{children(id)}</div>;
}
const T = ({ label, value, set, wide, ...p }: { label: string; value: string; set: (v: string) => void; wide?: boolean } & Omit<React.ComponentProps<"input">, "value">) => <L label={label} wide={wide}>{(id) => <input id={id} className="field h-9" value={value} onChange={(e) => set(e.target.value)} {...p} />}</L>;
const Y = ({ label, value, set }: { label: string; value: number | null; set: (v: number | null) => void }) => <T label={label} type="number" min={1940} max={2100} value={value?.toString() ?? ""} set={(v) => set(v ? Number(v) : null)} />;

export function ProfileEditor({ initial, countries, skills, languages, documentId, submitLabel = "Save profile" }: { initial: ProfileInput; countries: Record<string, string>; skills: string[]; languages: string[]; documentId?: string; submitLabel?: string }) {
  const [p, setP] = useState(initial), [skill, setSkill] = useState("");
  const put = (x: Partial<ProfileInput>) => setP((o) => ({ ...o, ...x }));
  const edit = <K extends Lists>(k: K, i: number, x: Partial<ProfileInput[K][number]>) => setP((o) => ({ ...o, [k]: o[k].map((v, n) => (n === i ? { ...v, ...x } : v)) }));
  const drop = (k: Lists, i: number) => setP((o) => ({ ...o, [k]: o[k].filter((_, n) => n !== i) }));
  const addSkill = () => { const n = skill.split(",").map((s) => s.trim()).filter((s) => s && !p.skills.some((x) => x.toLowerCase() === s.toLowerCase())); if (n.length) put({ skills: [...p.skills, ...n] }); setSkill(""); };
  const Group = <K extends Lists>({ k, title, blank, noun, render }: { k: K; title: string; noun: string; blank: ProfileInput[K][number]; render: (v: ProfileInput[K][number], set: (x: Partial<ProfileInput[K][number]>) => void) => ReactNode }) => (
    <fieldset className="grid gap-3 border-t pt-5"><legend className="float-left font-display text-lg font-semibold">{title}</legend>
      {p[k].map((v, i) => <div key={i} className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">{render(v, (x) => edit(k, i, x))}<Button variant="ghost" size="sm" type="button" className="w-fit text-destructive" onClick={() => drop(k, i)}><Trash2 />Remove {noun}</Button></div>)}
      <Button variant="outline" size="sm" type="button" className="w-fit" onClick={() => put({ [k]: [...p[k], blank] } as Partial<ProfileInput>)}><Plus />Add {noun}</Button>
    </fieldset>
  );
  return (
    <ActionForm action={saveProfileAction} className="grid gap-6">
      <input type="hidden" name="profile" value={JSON.stringify(p)} />{documentId && <input type="hidden" name="documentId" value={documentId} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <T wide label="Headline" value={p.headline} set={(headline) => put({ headline })} maxLength={120} placeholder="Finance officer with NGO experience" />
        <L wide label="Summary">{(id) => <textarea id={id} rows={4} maxLength={2000} className="field" value={p.summary} onChange={(e) => put({ summary: e.target.value })} />}</L>
        <T label="City" value={p.city} set={(city) => put({ city })} maxLength={80} />
        <L label="Country">{(id) => <select id={id} className="field h-9 py-0" value={p.countryCode ?? ""} onChange={(e) => put({ countryCode: e.target.value || null })}><option value="">Not set</option>{Object.entries(countries).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>}</L>
      </div>
      <fieldset className="grid gap-3 border-t pt-5"><legend className="float-left font-display text-lg font-semibold">Skills</legend>
        <ul className="flex flex-wrap gap-1.5">{p.skills.map((s) => <li key={s} className="inline-flex items-center gap-1 rounded bg-secondary py-1 pr-1 pl-2.5 text-sm">{s}<button type="button" aria-label={`Remove ${s}`} className="rounded p-0.5 hover:bg-background" onClick={() => put({ skills: p.skills.filter((x) => x !== s) })}><X className="size-3.5" /></button></li>)}</ul>
        <div className="flex max-w-md gap-2"><input aria-label="Add a skill" list="skill-list" className="field h-9" value={skill} placeholder="Add a skill" onChange={(e) => setSkill(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSkill(); } }} /><datalist id="skill-list">{skills.map((s) => <option key={s} value={s} />)}</datalist><Button type="button" variant="outline" onClick={addSkill}>Add</Button></div>
      </fieldset>
      {Group({ k: "experiences", title: "Work history", noun: "role", blank: { title: "", company: "", industry: "", location: "", start: "", end: "", current: false, description: "" }, render: (v, set) => <>
        <T label="Job title" value={v.title} set={(title) => set({ title })} maxLength={120} /><T label="Employer" value={v.company} set={(company) => set({ company })} maxLength={120} />
        <T label="Start" type="month" value={v.start} set={(start) => set({ start })} /><div className="grid gap-1.5"><T label="End" type="month" value={v.current ? "" : v.end} disabled={v.current} set={(end) => set({ end })} /><label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-primary" checked={v.current} onChange={(e) => set({ current: e.target.checked, end: "" })} />I work here now</label></div>
        <T label="Location" value={v.location} set={(location) => set({ location })} maxLength={120} /><L label="Industry">{(id) => <select id={id} className="field h-9 py-0" value={v.industry} onChange={(e) => set({ industry: e.target.value })}><option value="">Not set</option>{INDUSTRIES.map((x) => <option key={x}>{x}</option>)}</select>}</L>
        <L wide label="What you did, one point per line">{(id) => <textarea id={id} rows={4} maxLength={4000} className="field" value={v.description} onChange={(e) => set({ description: e.target.value })} />}</L></> })}
      {Group({ k: "education", title: "Education", noun: "education", blank: { institution: "", degree: "", field: "", level: "NONE", startYear: null, endYear: null }, render: (v, set) => <>
        <T label="School or university" value={v.institution} set={(institution) => set({ institution })} maxLength={160} /><T label="Qualification" value={v.degree} set={(degree) => set({ degree })} maxLength={160} />
        <L label="Level">{(id) => <select id={id} className="field h-9 py-0" value={v.level} onChange={(e) => set({ level: e.target.value as typeof v.level })}>{Object.entries(EDUCATION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}</L><div className="grid grid-cols-2 gap-2"><Y label="Start year" value={v.startYear} set={(startYear) => set({ startYear })} /><Y label="End year" value={v.endYear} set={(endYear) => set({ endYear })} /></div></> })}
      {Group({ k: "certifications", title: "Certifications", noun: "certification", blank: { name: "", issuer: "", year: null }, render: (v, set) => <><T label="Name" value={v.name} set={(name) => set({ name })} maxLength={160} /><div className="grid grid-cols-[1fr_6rem] gap-2"><T label="Issued by" value={v.issuer} set={(issuer) => set({ issuer })} maxLength={120} /><Y label="Year" value={v.year} set={(year) => set({ year })} /></div></> })}
      {Group({ k: "languages", title: "Languages", noun: "language", blank: { name: "", level: "" }, render: (v, set) => <><T label="Language" list="lang-list" value={v.name} set={(name) => set({ name })} maxLength={40} /><L label="Level">{(id) => <select id={id} className="field h-9 py-0" value={v.level} onChange={(e) => set({ level: e.target.value })}>{[...new Set(["", v.level, "basic", "conversational", "fluent", "native"])].map((x) => <option key={x} value={x}>{x ? x[0].toUpperCase() + x.slice(1) : "Not set"}</option>)}</select>}</L></> })}
      <datalist id="lang-list">{languages.map((l) => <option key={l} value={l} />)}</datalist>
      {Group({ k: "projects", title: "Portfolio and projects", noun: "project", blank: { name: "", url: "", description: "" }, render: (v, set) => <><T label="Name" value={v.name} set={(name) => set({ name })} maxLength={120} /><T label="Link" type="url" placeholder="https://" value={v.url} set={(url) => set({ url })} /><T wide label="Description" value={v.description} set={(description) => set({ description })} maxLength={1000} /></> })}
      <div className="sticky bottom-0 -mx-1 border-t bg-card px-1 py-3"><Submit className="h-10">{submitLabel}</Submit></div>
    </ActionForm>
  );
}
