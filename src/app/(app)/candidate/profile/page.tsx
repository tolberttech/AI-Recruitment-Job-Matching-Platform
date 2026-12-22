import Link from "next/link";
import { savePreferences, saveVisibility } from "@/app/actions/candidate";
import { ActionForm, Check, Checks, Input, Select, Submit } from "@/components/form";
import { PageHeader, Panel, Status } from "@/components/kit";
import { ProfileEditor } from "@/components/profile-editor";
import { Button } from "@/components/ui/button";
import { LANGUAGE_NAMES } from "@/domain/cv";
import { EMPLOYMENT_TYPES, INDUSTRIES, WORK_MODES } from "@/domain/labels";
import { SKILL_NAMES } from "@/domain/skills";
import { aiProvider } from "@/server/ai/provider";
import { fullProfile, toInput } from "@/server/candidates";
import { db } from "@/server/db";
import { requireCandidate } from "@/server/guard";

export const metadata = { title: "Profile" };
export default async function Page() {
  const { user, profile } = await requireCandidate();
  const [p, countries] = await Promise.all([fullProfile(profile.id), db.country.findMany({ where: { active: true }, orderBy: { name: "asc" } })]);
  const names = Object.fromEntries(countries.map((c) => [c.code, c.name])), currencies = ["USD", ...new Set(countries.map((c) => c.currency))];
  return (
    <>
      <PageHeader title="Profile" description={user.name}><Status value={p.published ? "PUBLISHED" : "DRAFT"} /><Button asChild variant="outline" size="sm"><Link href="/candidate/cv">Fill from a CV</Link></Button></PageHeader>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Panel><ProfileEditor key={p.updatedAt.getTime()} initial={toInput(p)} countries={names} skills={SKILL_NAMES} languages={LANGUAGE_NAMES} /></Panel>
        <div className="grid h-fit gap-6">
          <Panel id="visibility" title="Who can see you">
            <ActionForm action={saveVisibility} className="grid gap-4">
              <Check name="published" defaultChecked={p.published} label="Publish my profile" hint="Needed before you can apply for jobs." />
              <Check name="searchable" defaultChecked={p.visibility === "SEARCHABLE"} label="Let employers find me" hint="They see your first name, surname initial and job details. No contact details or files." />
              <p className="border-t pt-4 text-sm font-medium">After I apply, show the employer my</p>
              <Check name="showEmail" defaultChecked={p.showEmail} label="Email address" /><Check name="showPhone" defaultChecked={p.showPhone} label="Phone number" hint={user.phone ? undefined : "Add your number in account settings first."} />
              <Check name="showSalary" defaultChecked={p.showSalary} label="Salary expectation" hint="Also shown in search if employers can find you." />
              <div className="border-t pt-4"><Check name="aiConsent" defaultChecked={!!p.aiConsentAt} label="Allow outside AI processing" hint={`Your CV and profile text, without your account name, email or phone, may be processed by the AI provider this site uses${aiProvider() ? "" : " (none is connected at the moment)"}. A CV file's own text can contain contact details. Without this, only our built-in engine reads them.`} /></div>
              <Submit>Save visibility</Submit>
            </ActionForm>
          </Panel>
          <Panel title="What you are looking for">
            <ActionForm action={savePreferences} className="grid gap-4">
              <Checks label="Employment type" name="employmentTypes" options={EMPLOYMENT_TYPES} selected={p.employmentTypes} /><Checks label="Work arrangement" name="workModes" options={WORK_MODES} selected={p.workModes} />
              <Select label="Preferred countries" name="preferredCountries" multiple defaultValue={p.preferredCountries} options={names} className="h-32" hint="Hold Ctrl or Cmd to choose several." /><Select label="Preferred industries" name="preferredIndustries" multiple defaultValue={p.preferredIndustries} options={INDUSTRIES} className="h-32" />
              <div className="grid grid-cols-[1fr_6rem] gap-2"><Input label="Lowest monthly pay" name="salaryMin" type="number" min={0} defaultValue={p.salaryMin ?? ""} /><Select label="Currency" name="salaryCurrency" options={currencies} defaultValue={p.salaryCurrency} /></div>
              <Submit>Save preferences</Submit>
            </ActionForm>
          </Panel>
        </div>
      </div>
    </>
  );
}
