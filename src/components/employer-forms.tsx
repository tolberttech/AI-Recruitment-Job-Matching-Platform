"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { apiKeyAction, bulkMove, draftJobAction, insightsAction, inviteMember, kitAction, saveJobAction, scheduleAction } from "@/app/actions/employer";
import { EDUCATION, EMPLOYMENT_TYPES, INDUSTRIES, INTERVIEW_FORMATS, LEVELS, WORK_MODES } from "@/domain/labels";
import type { FormState } from "@/server/action";
import type { AiResult } from "@/server/ai/run";
import type { JobDraft } from "@/server/assistants";
import { ActionForm, Check, Input, Select, Submit, Textarea, useHydrated, type Action } from "./form";
import { Button } from "./ui/button";

const engine = (r: AiResult<unknown>) => `${r.engine === "local" ? "Built-in engine" : "AI model"}. ${r.note ?? "Check the result before you rely on it."}`;
function useAi<T>(action: Action) {
  const [pending, start] = useTransition(), [result, setResult] = useState<AiResult<T> | null>(null);
  const run = (fd: FormData) => start(async () => { let s: FormState; try { s = await action({}, fd); } catch { s = { ok: false, message: "We could not reach the server. Try again." }; } if (s.ok) setResult(s.data as AiResult<T>); else toast.error(s.message ?? Object.values(s.errors ?? {})[0]); });
  return { pending, result, run, clear: () => setResult(null) };
}
const AiButton = ({ pending, onClick, children }: { pending: boolean; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void; children: ReactNode }) => { const ready = useHydrated(); return <Button type="button" variant="outline" disabled={pending || !ready} onClick={onClick}>{pending ? <Loader2 className="animate-spin" /> : <Sparkles />}{children}</Button>; };

const List = ({ title, items }: { title: string; items: string[] }) => items.length > 0 && <div><p className="font-medium">{title}</p><ul className="list-disc pl-5">{items.map((x) => <li key={x}>{x}</li>)}</ul></div>;

export type JobValues = Record<"title" | "description" | "responsibilities" | "qualifications" | "preferred" | "instructions" | "evaluationNotes" | "category" | "industry" | "countryCode" | "city" | "workMode" | "employmentType" | "level" | "educationLevel" | "minYears" | "salaryMin" | "salaryMax" | "salaryCurrency" | "requiredSkills" | "preferredSkills" | "languages" | "certifications" | "departmentId" | "clientId" | "expiresAt", string> & { showSalary: boolean; isNgo: boolean };
export function JobForm({ initial, id, live, countries, currencies, categories, departments, clients }: { initial: JobValues; id?: string; live?: boolean; countries: Record<string, string>; currencies: string[]; categories: string[]; departments: Record<string, string>; clients: Record<string, string> | null }) {
  const [v, setV] = useState(initial), [n, setN] = useState(0);
  const ai = useAi<JobDraft>(draftJobAction), d = ai.result?.data;
  const read = (f: HTMLFormElement): JobValues => ({ ...v, ...(Object.fromEntries(new FormData(f)) as Partial<JobValues>), showSalary: (f.elements.namedItem("showSalary") as HTMLInputElement).checked, isNgo: (f.elements.namedItem("isNgo") as HTMLInputElement).checked });
  const draft = (f: HTMLFormElement) => {
    const now = read(f), fd = new FormData();
    setV(now);
    for (const k of ["title", "industry", "level", "employmentType", "workMode", "qualifications", "responsibilities"] as const) fd.set(k, now[k]);
    fd.set("department", departments[now.departmentId] ?? ""); fd.set("skills", now.requiredSkills); fd.set("location", [now.city, countries[now.countryCode]].filter(Boolean).join(", "));
    fd.set("salary", now.showSalary && now.salaryMin ? `${now.salaryCurrency} ${now.salaryMin}${now.salaryMax ? ` to ${now.salaryMax}` : ""} per month` : "");
    ai.run(fd);
  };
  const use = (f: HTMLFormElement) => {
    if (!d) return;
    const b = (x: string[]) => x.join("\n"), now = read(f);
    setV({ ...now, description: d.description, responsibilities: b(d.responsibilities) || now.responsibilities, qualifications: b(d.requiredQualifications) || now.qualifications, preferred: b(d.preferredQualifications) || now.preferred, requiredSkills: d.requiredSkills.join(", ") || now.requiredSkills, preferredSkills: d.preferredSkills.join(", ") || now.preferredSkills, instructions: d.applicationInstructions, evaluationNotes: `Criteria\n${b(d.evaluationCriteria)}\n\nInterview questions\n${b(d.interviewQuestions)}` });
    setN(n + 1); ai.clear();
    toast.success("Draft added to the form. Edit it before you publish.");
  };
  return (
    <ActionForm action={saveJobAction} className="grid gap-6"><div key={n} className="grid gap-6">
      {id && <input type="hidden" name="id" value={id} />}
      <div className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2 sm:p-5">
        <h2 className="text-lg font-semibold sm:col-span-2">Basics</h2>
        <Input wrap="sm:col-span-2" label="Job title" name="title" required defaultValue={v.title} maxLength={120} />
        {clients && <Select label="Client" name="clientId" options={clients} blank="No client" defaultValue={v.clientId} hint="Applicants see your agency name, not the client's." />}
        <Select label="Department" name="departmentId" options={departments} blank="None" defaultValue={v.departmentId} optional />
        <Select label="Category" name="category" options={categories} blank="Choose a category" defaultValue={v.category} /><Select label="Industry" name="industry" options={INDUSTRIES} blank="Choose an industry" defaultValue={v.industry} />
        <Select label="Country" name="countryCode" options={countries} blank="Choose a country" defaultValue={v.countryCode} required /><Input label="City" name="city" defaultValue={v.city} maxLength={80} />
        <Select label="Work arrangement" name="workMode" options={WORK_MODES} defaultValue={v.workMode} /><Select label="Employment type" name="employmentType" options={EMPLOYMENT_TYPES} defaultValue={v.employmentType} />
        <Select label="Level" name="level" options={LEVELS} defaultValue={v.level} /><Input label="Years of relevant experience" name="minYears" type="number" min={0} max={40} defaultValue={v.minYears} />
        <Select label="Minimum education" name="educationLevel" options={EDUCATION} defaultValue={v.educationLevel} /><Input label="Closing date" name="expiresAt" type="date" defaultValue={v.expiresAt} optional hint="Leave empty to use the standard listing period." />
        <div className="grid grid-cols-[1fr_1fr_6rem] gap-2 sm:col-span-2"><Input label="Monthly pay from" name="salaryMin" type="number" min={0} defaultValue={v.salaryMin} optional /><Input label="To" name="salaryMax" type="number" min={0} defaultValue={v.salaryMax} optional /><Select label="Currency" name="salaryCurrency" options={currencies} defaultValue={v.salaryCurrency} /></div>
        <Check name="showSalary" defaultChecked={v.showSalary} label="Show pay to applicants" hint="Jobs with visible pay appear in salary searches." /><Check name="isNgo" defaultChecked={v.isNgo} label="NGO or international development job" />
      </div>
      <div className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2 sm:p-5">
        <div className="sm:col-span-2"><h2 className="text-lg font-semibold">Requirements</h2><p className="text-sm text-muted-foreground">These decide match scores, so list as required only what the job truly needs. Separate items with commas.</p></div>
        <Textarea label="Required skills" name="requiredSkills" rows={2} defaultValue={v.requiredSkills} /><Textarea label="Preferred skills" name="preferredSkills" rows={2} defaultValue={v.preferredSkills} optional />
        <Input label="Languages" name="languages" defaultValue={v.languages} optional /><Input label="Certifications" name="certifications" defaultValue={v.certifications} optional />
      </div>
      <div className="grid gap-4 rounded-lg border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Advert</h2><p className="text-sm text-muted-foreground">Fill in the title and requirements, add rough notes, then ask for a draft.</p></div><AiButton pending={ai.pending} onClick={(e) => draft(e.currentTarget.form!)}>Write a draft</AiButton></div>
        {d && ai.result && <div className="grid gap-3 rounded-md border border-primary/50 bg-accent/40 p-4 text-sm" role="region" aria-label="Suggested draft"><p className="font-display text-base font-semibold">Suggested draft</p><p className="whitespace-pre-line">{d.description}</p><List title="Responsibilities" items={d.responsibilities} /><List title="Required qualifications" items={d.requiredQualifications} /><List title="Preferred qualifications" items={d.preferredQualifications} /><List title="Other title ideas" items={d.titleSuggestions.filter((t) => t !== v.title)} /><List title="Evaluation criteria (private)" items={d.evaluationCriteria} /><List title="Interview questions (private)" items={d.interviewQuestions} /><p className="text-xs text-muted-foreground">{engine(ai.result)}</p><div className="flex gap-2"><Button type="button" size="sm" onClick={(e) => use(e.currentTarget.form!)}>Use this draft</Button><Button type="button" size="sm" variant="ghost" onClick={ai.clear}>Discard</Button></div></div>}
        <Textarea label="Description" name="description" required rows={8} defaultValue={v.description} /><Textarea label="Responsibilities" name="responsibilities" rows={6} defaultValue={v.responsibilities} hint="One per line." />
        <Textarea label="Required qualifications" name="qualifications" rows={4} defaultValue={v.qualifications} hint="One per line." /><Textarea label="Preferred qualifications" name="preferred" rows={3} defaultValue={v.preferred} optional />
        <Textarea label="How to apply" name="instructions" rows={3} defaultValue={v.instructions} optional /><Textarea label="Private evaluation notes" name="evaluationNotes" rows={5} defaultValue={v.evaluationNotes} optional hint="Criteria and interview questions. Applicants never see these." />
      </div></div>
      <div className="flex flex-wrap gap-2"><Submit name="intent" value="save" variant={live ? "default" : "outline"} className="h-10">{live ? "Save changes" : "Save draft"}</Submit>{!live && <Submit name="intent" value="publish" className="h-10">Publish job</Submit>}</div>
    </ActionForm>
  );
}

export interface InterviewValues { id?: string; startsAt: string; timezone: string; durationMin: string; format: string; location: string; meetingUrl: string; instructions: string; criteria: string }
export function ScheduleForm({ applicationId, initial, zones }: { applicationId: string; initial: InterviewValues; zones: string[] }) {
  const [format, setFormat] = useState(initial.format), [criteria, setCriteria] = useState(initial.criteria);
  const kit = useAi<{ criteria: string[]; questions: string[] }>(kitAction);
  return (
    <ActionForm action={scheduleAction} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="applicationId" value={applicationId} />{initial.id && <input type="hidden" name="id" value={initial.id} />}
      <Input label="Date and time" name="startsAt" type="datetime-local" required defaultValue={initial.startsAt} /><Select label="Time zone" name="timezone" options={zones} defaultValue={initial.timezone} />
      <Input label="Length in minutes" name="durationMin" type="number" min={10} max={480} step={5} defaultValue={initial.durationMin} /><Select label="Format" name="format" options={INTERVIEW_FORMATS} value={format} onChange={(e) => setFormat(e.target.value)} />
      {format === "ONLINE" ? <Input wrap="sm:col-span-2" label="Meeting link" name="meetingUrl" type="url" defaultValue={initial.meetingUrl} optional hint="Leave empty and we create a video room for you." /> : <Input wrap="sm:col-span-2" label={format === "ONSITE" ? "Address" : "Phone details"} name="location" defaultValue={initial.location} optional={format === "PHONE"} />}
      <Textarea wrap="sm:col-span-2" label="Instructions for the candidate" name="instructions" rows={3} defaultValue={initial.instructions} optional />
      <Textarea wrap="sm:col-span-2" label="Scorecard criteria" name="criteria" rows={5} value={criteria} onChange={(e) => setCriteria(e.target.value)} hint="One per line. Use the same criteria for every candidate for this job." />
      <div className="sm:col-span-2"><AiButton pending={kit.pending} onClick={() => { const fd = new FormData(); fd.set("applicationId", applicationId); kit.run(fd); }}>Suggest criteria and questions</AiButton>
        {kit.result && <div className="mt-3 grid gap-2 rounded-md border bg-accent/40 p-3 text-sm"><p className="font-medium">Criteria</p><ul className="list-disc pl-5">{kit.result.data.criteria.map((x) => <li key={x}>{x}</li>)}</ul><Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => setCriteria(kit.result!.data.criteria.join("\n"))}>Use these criteria</Button><p className="font-medium">Questions to ask</p><ul className="list-disc pl-5">{kit.result.data.questions.map((x) => <li key={x}>{x}</li>)}</ul><p className="text-xs text-muted-foreground">{engine(kit.result)}</p></div>}</div>
      <Submit className="h-10 w-fit">{initial.id ? "Send new time" : "Send invitation"}</Submit>
    </ActionForm>
  );
}

/** Wraps the applications table so rows can be ticked, moved together or compared. */
export function BulkBar({ stages, children }: { stages: Record<string, string>; children: ReactNode }) {
  const router = useRouter();
  return (
    <ActionForm action={bulkMove} reset confirm="Move the selected applications? Candidates are told when a stage has notifications on." className="grid gap-3">
      {children}
      <div className="sticky bottom-0 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3"><span className="text-sm">With selected:</span><select name="stageId" aria-label="Move selected to" required className="field h-8 w-auto py-0 text-sm" defaultValue=""><option value="" disabled>Choose a stage</option>{Object.entries(stages).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><Submit size="sm">Move</Submit>
        <Button type="button" size="sm" variant="outline" onClick={(e) => { const ids = new FormData(e.currentTarget.form!).getAll("ids"); if (ids.length < 2 || ids.length > 4) toast.error("Select two to four applications to compare."); else router.push(`/employer/applications/compare?ids=${ids.join(",")}`); }}>Compare</Button></div>
    </ActionForm>
  );
}

function OneTime({ value, label }: { value: string; label: string }) {
  return <div className="mt-3 rounded-md border bg-accent/40 p-3 text-sm"><p className="font-medium">{label}</p><code className="mt-1 block text-xs break-all select-all">{value}</code><Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => navigator.clipboard.writeText(value).then(() => toast.success("Copied."), () => toast.error("Select the text and copy it."))}>Copy</Button></div>;
}
export function InviteForm() {
  const [url, setUrl] = useState("");
  return <><ActionForm action={inviteMember} reset onResult={(s) => setUrl(s.ok && typeof s.data === "string" ? s.data : "")} className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end"><Input label="Work email" name="email" type="email" required /><Select label="Role" name="role" options={{ RECRUITER: "Recruiter", ADMIN: "Admin", VIEWER: "Viewer" }} /><Submit className="h-10">Invite</Submit></ActionForm>{url && <OneTime value={url} label="Send this link to your colleague" />}</>;
}
export function ApiKeyForm() {
  const [key, setKey] = useState("");
  return <><ActionForm action={apiKeyAction} reset onResult={(s) => setKey(s.ok && typeof s.data === "string" ? s.data : "")} className="flex flex-wrap items-end gap-3"><Input label="Key name" name="name" required maxLength={60} placeholder="HR system" /><Submit className="h-10">Create key</Submit></ActionForm>{key && <OneTime value={key} label="Copy this key now. It is shown only once." />}</>;
}
export function AiInsights({ days, initial }: { days: number; initial: string[] }) {
  const ai = useAi<{ insights: string[] }>(insightsAction);
  return <div className="grid gap-3"><ul className="list-disc space-y-2 pl-5 text-sm">{(ai.result?.data.insights ?? initial).map((x) => <li key={x}>{x}</li>)}</ul><p className="text-xs text-muted-foreground">{ai.result ? engine(ai.result) : "From fixed rules applied to the figures above."}</p><AiButton pending={ai.pending} onClick={() => { const fd = new FormData(); fd.set("days", String(days)); ai.run(fd); }}>Suggest improvements</AiButton></div>;
}
