import { notFound } from "next/navigation";
import { reanalyse } from "@/app/actions/candidate";
import { ActionButton } from "@/components/form";
import { EngineNote, Notice, PageHeader, Panel } from "@/components/kit";
import { ProfileEditor } from "@/components/profile-editor";
import { LANGUAGE_NAMES, type ParsedCv } from "@/domain/cv";
import { SKILL_NAMES } from "@/domain/skills";
import { fullProfile, mergeCv, toInput } from "@/server/candidates";
import { db } from "@/server/db";
import { requireCandidate } from "@/server/guard";

export const metadata = { title: "Check your CV details" };
export const maxDuration = 120;
export default async function Page({ params }: PageProps<"/candidate/cv/[id]">) {
  const { profile } = await requireCandidate(), { id } = await params;
  const [d, countries] = await Promise.all([db.document.findFirst({ where: { id, profileId: profile.id, kind: "CV" }, include: { analysis: true } }), db.country.findMany({ where: { active: true }, orderBy: { name: "asc" } })]);
  if (!d?.analysis) notFound();
  const a = d.analysis, list = (v: unknown) => v as string[];
  return (
    <>
      <PageHeader back={["/candidate/cv", "CV and documents"]} title={a.appliedAt ? "CV analysis" : "Check your details"} description={d.filename}><ActionButton action={reanalyse} values={{ id: d.id }}>Read again</ActionButton></PageHeader>
      <Notice tone={a.appliedAt ? "good" : "warn"} className="mb-6">{a.appliedAt ? "These details were saved to your profile. Saving again will replace your profile with what is below." : "Nothing has been saved yet. Correct anything that is wrong or missing, then save."}</Notice>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Panel><ProfileEditor key={a.createdAt.getTime() + a.engine} documentId={d.id} submitLabel="Save to my profile" initial={mergeCv(toInput(await fullProfile(profile.id)), a.extracted as unknown as ParsedCv)} countries={Object.fromEntries(countries.map((c) => [c.code, c.name]))} skills={SKILL_NAMES} languages={LANGUAGE_NAMES} /></Panel>
        <div className="grid h-fit gap-6">
          <Panel title="Missing or unclear">{list(a.issues).length ? <ul className="list-disc space-y-2 pl-5 text-sm">{list(a.issues).map((x) => <li key={x}>{x}</li>)}</ul> : <p className="text-sm text-muted-foreground">Nothing stood out.</p>}</Panel>
          <Panel title="Ways to improve your CV">{list(a.suggestions).length ? <ul className="list-disc space-y-2 pl-5 text-sm">{list(a.suggestions).map((x) => <li key={x}>{x}</li>)}</ul> : <p className="text-sm text-muted-foreground">No suggestions.</p>}</Panel>
          <EngineNote engine={a.engine} note={d.usedOcr ? "This file was a scan, so check spelling and dates carefully." : "Details not found in your document are left blank, never guessed."} />
        </div>
      </div>
    </>
  );
}
