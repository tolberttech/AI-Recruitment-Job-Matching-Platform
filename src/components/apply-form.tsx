"use client";
import { useState } from "react";
import { applyAction, draftLetter } from "@/app/actions/candidate";
import type { AiResult } from "@/server/ai/run";
import { ActionButton, ActionForm, Check, Field, Select, Submit } from "./form";

type Draft = AiResult<{ letter: string }> & { warnings: string[] };
export function ApplyForm({ jobId, cvs, premium, source }: { jobId: string; cvs: Record<string, string>; premium: boolean; source: string }) {
  const [text, setText] = useState(""), [draft, setDraft] = useState<Draft | null>(null);
  return (
    <div className="grid gap-4">
      {premium
        ? <div><ActionButton action={draftLetter} values={{ jobId }} onResult={(s) => { if (s.ok) { const d = s.data as Draft; setDraft(d); setText(d.data.letter); } }}>Draft a cover letter</ActionButton><p className="mt-1.5 text-xs text-muted-foreground">Uses only your profile. It replaces the text below, and you edit it before sending.</p></div>
        : <p className="text-sm text-muted-foreground">Premium can draft a cover letter from your profile. <a href="/candidate/billing" className="link">See Premium</a></p>}
      <ActionForm action={applyAction} className="grid gap-4">
        <input type="hidden" name="jobId" value={jobId} /><input type="hidden" name="source" value={source} /><input type="hidden" name="aiAssisted" value={draft ? "1" : "0"} />
        <Select label="CV to send" name="documentId" options={cvs} blank="Send my profile without a CV file" defaultValue={Object.keys(cvs)[0] ?? ""} />
        <Field label="Cover letter" name="coverLetter" optional><textarea id="coverLetter" name="coverLetter" rows={9} maxLength={6000} value={text} onChange={(e) => setText(e.target.value)} className="field" /></Field>
        {draft && draft.warnings.length > 0 && <p className="rounded-md bg-sun-soft px-3 py-2 text-sm text-sun-ink">This draft mentions skills that are not in your profile: {draft.warnings.join(", ")}. Remove them unless they are true.</p>}
        {draft && <Check name="reviewed" required label="I have read this letter and everything in it is true" />}
        <p className="text-xs text-muted-foreground">The employer will see your name, profile, match summary and the CV you choose. Your email and phone follow your privacy settings. If you withdraw, they lose access to your CV.</p>
        <Submit className="h-10">Send application</Submit>
      </ActionForm>
    </div>
  );
}
