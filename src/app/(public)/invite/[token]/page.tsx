import Link from "next/link";
import { acceptInviteAction } from "@/app/actions/account";
import { ActionButton } from "@/components/form";
import { Button } from "@/components/ui/button";
import { MEMBER_ROLES } from "@/domain/labels";
import { currentUser } from "@/server/guard";
import { findInvite } from "@/server/orgs";

export const metadata = { title: "Team invitation", referrer: "no-referrer" as const };
export default async function Page({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params, inv = await findInvite(token), u = await currentUser(), next = encodeURIComponent(`/invite/${token}`);
  return (
    <div className="mx-auto max-w-md px-4 py-16">
      {!inv ? <><h1 className="text-3xl font-semibold">This invitation is no longer valid</h1><p className="mt-3 text-muted-foreground">It has expired or was already used. Ask your colleague for a new one.</p></> : <>
        <h1 className="text-3xl font-semibold">Join {inv.org.name}</h1>
        <p className="mt-3 mb-6 text-muted-foreground">You were invited as {MEMBER_ROLES[inv.role].toLowerCase()}, using {inv.email}.</p>
        {u ? <ActionButton action={acceptInviteAction} values={{ token }} variant="default" size="default">Join the team</ActionButton> : <div className="flex gap-2"><Button asChild><Link href={`/register?next=${next}`}>Create an account</Link></Button><Button asChild variant="outline"><Link href={`/login?next=${next}`}>Sign in</Link></Button></div>}
      </>}
    </div>
  );
}
