import Link from "next/link";
import { saveCompany, verifyRequest } from "@/app/actions/employer";
import { ActionForm, Input, Select, Submit, Textarea } from "@/components/form";
import { Logo, Notice, PageHeader, Panel, Status } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { INDUSTRIES, VERIFICATION } from "@/domain/labels";
import { db } from "@/server/db";
import { hasRole, requireOrg } from "@/server/guard";

export const metadata = { title: "Company profile" };
export default async function Page() {
  const c = await requireOrg(), o = c.org, admin = hasRole(c, "ADMIN");
  const countries = Object.fromEntries((await db.country.findMany({ where: { active: true }, orderBy: { name: "asc" } })).map((x) => [x.code, x.name]));
  return (
    <><PageHeader title={o.type === "AGENCY" ? "Agency profile" : "Company profile"}><Status value={o.verification} map={VERIFICATION} /><Button asChild variant="outline" size="sm"><Link href={`/companies/${o.slug}`}>Public page</Link></Button></PageHeader>
      {!admin && <Notice className="mb-6">Only owners and admins can change these details.</Notice>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <Panel title="Details"><ActionForm action={saveCompany} className="grid gap-4 sm:grid-cols-2"><fieldset disabled={!admin} className="contents">
          <Input wrap="sm:col-span-2" label="Name" name="name" defaultValue={o.name} required /><Select label="Industry" name="industry" options={INDUSTRIES} blank="Choose an industry" defaultValue={o.industry} /><Select label="Size" name="size" options={["1 to 10", "11 to 50", "51 to 200", "201 to 1,000", "More than 1,000"]} blank="Choose a size" defaultValue={o.size} />
          <Select label="Country" name="countryCode" options={countries} defaultValue={o.countryCode} /><Input label="City" name="city" defaultValue={o.city} /><Input wrap="sm:col-span-2" label="Website" name="website" type="url" placeholder="https://" defaultValue={o.website} optional />
          <Textarea wrap="sm:col-span-2" label="About" name="about" rows={6} defaultValue={o.about} /><div className="flex items-end gap-3 sm:col-span-2"><Logo org={o} size="size-16" /><Input wrap="flex-1" label="Logo" name="logo" type="file" accept=".png,.jpg,.jpeg,.webp" hint="PNG, JPG or WebP." optional /></div>{admin && <Submit className="w-fit">Save</Submit>}</fieldset></ActionForm></Panel>
        <Panel title="Verification" className="h-fit" description="Verified employers get a badge, and their jobs go live without waiting for a moderator unless something looks unusual.">
          {o.verification === "VERIFIED" ? <p className="text-sm">Your organisation is verified.</p> : o.verification === "PENDING" ? <p className="text-sm">We are checking your registration.</p> : <>{o.verificationReason && <Notice tone="bad" className="mb-3">{o.verificationReason}</Notice>}{admin && <ActionForm action={verifyRequest} className="grid gap-3"><Input label="Registration number" name="registrationNumber" defaultValue={o.registrationNumber} required hint="From your business or NGO registration certificate." /><Textarea label="Anything that helps us check" name="note" rows={3} defaultValue={o.verificationNote} optional hint="Registry link, official phone number or work email domain." /><Submit>Request verification</Submit></ActionForm>}</>}
        </Panel>
      </div></>
  );
}
