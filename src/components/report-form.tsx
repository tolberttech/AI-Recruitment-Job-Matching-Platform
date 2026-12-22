"use client";
import { submitReport } from "@/app/actions/account";
import { REPORT_REASONS } from "@/domain/labels";
import { ActionForm, Select, Submit, Textarea } from "./form";

export function ReportForm({ target, targetId, label }: { target: "JOB" | "ORGANIZATION" | "CANDIDATE"; targetId: string; label: string }) {
  return (
    <details className="rounded-lg border bg-card p-4 text-sm"><summary className="font-medium">{label}</summary>
      <ActionForm action={submitReport} reset className="mt-3 grid gap-3"><input type="hidden" name="target" value={target} /><input type="hidden" name="targetId" value={targetId} /><Select label="What is wrong?" name="reason" options={REPORT_REASONS} blank="Choose a reason" required /><Textarea label="Details" name="details" optional rows={3} maxLength={3000} /><Submit variant="outline">Send report</Submit></ActionForm>
    </details>
  );
}
