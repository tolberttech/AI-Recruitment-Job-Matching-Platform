import { deleteAccountAction, saveAccount } from "@/app/actions/account";
import { ActionForm, Check, Input, Submit } from "@/components/form";
import { PageHeader, Panel } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/server/guard";

export const metadata = { title: "Account settings" };
export default async function Page() {
  const u = await requireUser();
  return (
    <><PageHeader title="Account settings" description={u.email} />
      <div className="grid max-w-2xl gap-6">
        <Panel title="Details and notifications"><ActionForm action={saveAccount} className="grid gap-4"><Input label="Full name" name="name" defaultValue={u.name} required /><Input label="Phone" name="phone" type="tel" defaultValue={u.phone ?? ""} optional placeholder="+231770000000" hint="International format." /><Check name="emailNotices" defaultChecked={u.emailNotices} label="Send me email notifications" /><Check name="smsNotices" defaultChecked={u.smsNotices} label="Text me about interviews and decisions" hint="Where SMS is available. Your network may charge you." /><Submit className="w-fit">Save</Submit></ActionForm></Panel>
        <Panel title="Your data" description="Everything we hold about you, as a JSON file."><Button asChild variant="outline"><a href="/api/account/export">Download my data</a></Button></Panel>
        <Panel title="Delete account" description="This removes your profile, files, messages and applications straight away. If you are the only member of an organisation, it is deleted too. It cannot be undone."><ActionForm action={deleteAccountAction} className="grid gap-3"><Input label={`Type ${u.email} to confirm`} name="confirm" autoComplete="off" required /><Submit variant="destructive" className="w-fit dark:text-black">Delete my account</Submit></ActionForm></Panel>
      </div></>
  );
}
