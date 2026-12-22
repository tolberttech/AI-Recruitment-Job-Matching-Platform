"use client";
import { useState } from "react";
import { onboardAction } from "@/app/actions/account";
import { ActionForm, Input, Select, Submit } from "./form";
import { cn } from "@/lib/utils";

const KINDS = [["CANDIDATE", "I am looking for work", "Build a profile, get matched and apply."], ["EMPLOYER", "I am hiring", "Post jobs and manage applicants for one organisation."], ["AGENCY", "I run a recruitment agency", "Recruit for several client organisations."]] as const;
export function OnboardingForm({ initial, countries, trialDays }: { initial: string; countries: Record<string, string>; trialDays: number }) {
  const [kind, setKind] = useState(initial);
  return (
    <ActionForm action={onboardAction} className="grid gap-5">
      <fieldset className="grid gap-2"><legend className="sr-only">Account type</legend>
        {KINDS.map(([v, t, d]) => <label key={v} className={cn("flex cursor-pointer gap-3 rounded-lg border bg-card p-4", kind === v && "border-primary ring-1 ring-primary")}><input type="radio" name="kind" value={v} checked={kind === v} onChange={() => setKind(v)} className="mt-1 accent-primary" /><span><span className="font-medium">{t}</span><span className="block text-sm text-muted-foreground">{d}</span></span></label>)}
      </fieldset>
      {kind !== "CANDIDATE" && <Input label={kind === "AGENCY" ? "Agency name" : "Organisation name"} name="orgName" required minLength={2} maxLength={120} />}
      <Select label="Country" name="countryCode" options={countries} blank="Choose a country" required />
      {kind !== "CANDIDATE" && trialDays > 0 && <p className="text-sm text-muted-foreground">You get a {trialDays}-day trial. No payment details needed.</p>}
      <Submit className="h-10">Continue</Submit>
    </ActionForm>
  );
}
