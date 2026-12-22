import Link from "next/link";
import { removeDoc, uploadDoc } from "@/app/actions/candidate";
import { ActionButton, ActionForm, Submit } from "@/components/form";
import { date, Empty, Notice, PageHeader, Panel, Table } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { aiProvider } from "@/server/ai/provider";
import { db } from "@/server/db";
import { requireCandidate } from "@/server/guard";

export const metadata = { title: "CV and documents" };
// Reading a scanned document can take a while.
export const maxDuration = 120;
export default async function Page({ searchParams }: PageProps<"/candidate/cv">) {
  const { profile } = await requireCandidate(), q = await searchParams;
  const docs = await db.document.findMany({ where: { profileId: profile.id }, include: { analysis: { select: { appliedAt: true } } }, orderBy: { createdAt: "desc" } });
  const file = (accept: string) => <input type="file" name="file" aria-label="File" required accept={accept} className="field file:mr-3 file:rounded file:border-0 file:bg-secondary file:px-3 file:py-1 file:text-sm file:text-foreground" />;
  return (
    <>
      <PageHeader title="CV and documents" description="Files are private. An employer can open a CV only while an application that includes it is active." />
      {q.welcome && <Notice tone="good" className="mb-6">Start with your CV and we will fill in your profile for you to check. No CV? <Link href="/candidate/profile" className="underline">Write your profile yourself</Link>.</Notice>}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Upload a CV" description="PDF or DOCX, up to 5 MB. Scanned PDFs work too but take longer.">
          <ActionForm action={uploadDoc} className="grid gap-3"><input type="hidden" name="kind" value="CV" />{file(".pdf,.docx")}<Submit className="w-fit">Upload and read CV</Submit></ActionForm>
          {aiProvider() && !profile.aiConsentAt && <p className="mt-3 text-xs text-muted-foreground">We will use our built-in reader. For a deeper analysis, allow outside AI processing in your <Link href="/candidate/profile#visibility" className="link">profile settings</Link> first.</p>}
        </Panel>
        <Panel title="Upload a certificate" description="PDF, DOCX, PNG or JPG, up to 5 MB. Only you can open certificates."><ActionForm action={uploadDoc} reset className="grid gap-3"><input type="hidden" name="kind" value="CERTIFICATE" />{file(".pdf,.docx,.png,.jpg,.jpeg")}<Submit variant="outline" className="w-fit">Upload certificate</Submit></ActionForm></Panel>
      </div>
      {docs.length ? <Table head={["File", "Type", "Uploaded", ""]}>{docs.map((d) => <tr key={d.id}><td><a href={`/api/documents/${d.id}`} className="link [overflow-wrap:anywhere]">{d.filename}</a><p className="text-xs text-muted-foreground">{Math.max(1, Math.round(d.size / 1024))} KB{d.usedOcr && " · read from a scan"}</p></td><td>{d.kind === "CV" ? "CV" : "Certificate"}</td><td className="whitespace-nowrap">{date(d.createdAt)}</td><td><div className="flex justify-end gap-2">{d.kind === "CV" && <Button asChild size="sm" variant="outline"><Link href={`/candidate/cv/${d.id}`}>{d.analysis?.appliedAt ? "View analysis" : "Review"}</Link></Button>}<ActionButton action={removeDoc} values={{ id: d.id }} variant="ghost" confirm={`Delete ${d.filename}?`}>Delete</ActionButton></div></td></tr>)}</Table> : <Empty title="No documents yet">Your uploaded files will be listed here.</Empty>}
    </>
  );
}
