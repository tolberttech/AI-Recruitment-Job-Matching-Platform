import { apiKeyAction, departmentAction, memberAction, revokeInvite } from "@/app/actions/employer";
import { ApiKeyForm, InviteForm } from "@/components/employer-forms";
import { ActionButton, ActionForm, AutoSelect, Input, Submit } from "@/components/form";
import { date, PageHeader, Panel, Table, Tag } from "@/components/kit";
import { MEMBER_ROLES } from "@/domain/labels";
import { db } from "@/server/db";
import { hasRole, requireOrg } from "@/server/guard";

export const metadata = { title: "Team" };
export default async function Page() {
  const c = await requireOrg(), orgId = c.org.id, admin = hasRole(c, "ADMIN"), owner = c.role === "OWNER", L = c.ent.limits;
  const [members, invites, departments, keys] = await Promise.all([db.orgMember.findMany({ where: { orgId }, include: { user: { select: { name: true, email: true } } }, orderBy: { createdAt: "asc" } }), admin ? db.orgInvite.findMany({ where: { orgId, acceptedAt: null, expiresAt: { gt: new Date() } } }) : [], db.department.findMany({ where: { orgId }, include: { _count: { select: { jobs: true } } }, orderBy: { name: "asc" } }), admin ? db.apiKey.findMany({ where: { orgId, revokedAt: null }, orderBy: { createdAt: "desc" } }) : []]);
  const roles = owner ? MEMBER_ROLES : { ADMIN: "Admin", RECRUITER: "Recruiter", VIEWER: "Viewer" };
  return (
    <><PageHeader title="Team" description={`${members.length + invites.length} of ${L.seats === -1 ? "unlimited" : L.seats} seats in use`} />
      <div className="grid gap-6">
        <Table head={["Name", "Role", "Joined", ""]}>{members.map((m) => { const can = admin && m.userId !== c.user.id && (owner || m.role !== "OWNER"); return <tr key={m.id}><td><p className="font-medium">{m.user.name}{m.userId === c.user.id && " (you)"}</p><p className="text-muted-foreground">{m.user.email}</p></td><td>{can ? <AutoSelect action={memberAction} name="role" values={{ id: m.id }} options={roles} defaultValue={m.role} label={`Role for ${m.user.name}`} /> : MEMBER_ROLES[m.role]}</td><td className="whitespace-nowrap">{date(m.createdAt)}</td><td className="text-right">{can && <ActionButton action={memberAction} values={{ id: m.id, role: "REMOVE" }} variant="ghost" confirm={`Remove ${m.user.name} from the team?`}>Remove</ActionButton>}</td></tr>; })}</Table>
        {admin && <Panel title="Invite someone" description="Admins manage the company and billing. Recruiters manage jobs and applicants. Viewers can only read."><InviteForm />{invites.length > 0 && <ul className="mt-5 divide-y border-t">{invites.map((i) => <li key={i.id} className="flex flex-wrap items-center gap-3 py-2 text-sm"><span className="mr-auto">{i.email}</span><Tag>{MEMBER_ROLES[i.role]}</Tag><span className="text-muted-foreground">Expires {date(i.expiresAt)}</span><ActionButton action={revokeInvite} values={{ id: i.id }} variant="ghost">Cancel</ActionButton></li>)}</ul>}</Panel>}
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Departments" description={`${departments.length} of ${L.departments === -1 ? "unlimited" : L.departments}`}>{departments.length > 0 && <ul className="mb-4 divide-y text-sm">{departments.map((d) => <li key={d.id} className="flex items-center justify-between py-2"><span>{d.name} <span className="text-muted-foreground">· {d._count.jobs} job{d._count.jobs === 1 ? "" : "s"}</span></span>{admin && <ActionButton action={departmentAction} values={{ id: d.id, remove: "1" }} variant="ghost" confirm={`Remove ${d.name}? Its jobs are kept.`}>Remove</ActionButton>}</li>)}</ul>}{admin && <ActionForm action={departmentAction} reset className="flex items-end gap-2"><Input wrap="flex-1" label="New department" name="name" required maxLength={60} /><Submit variant="outline" className="h-10">Add</Submit></ActionForm>}</Panel>
          {admin && <Panel title="API keys" description="Let your other systems read your jobs and applications.">{L.apiAccess ? <>{keys.length > 0 && <ul className="mb-4 divide-y text-sm">{keys.map((k) => <li key={k.id} className="flex items-center justify-between gap-2 py-2"><span>{k.name} <code className="text-xs text-muted-foreground">{k.prefix}…</code><span className="block text-xs text-muted-foreground">{k.lastUsedAt ? `Last used ${date(k.lastUsedAt)}` : "Never used"}</span></span><ActionButton action={apiKeyAction} values={{ revoke: k.id }} variant="ghost" confirm="Revoke this key? Systems using it stop working at once.">Revoke</ActionButton></li>)}</ul>}<ApiKeyForm /></> : <p className="text-sm text-muted-foreground">API access is part of the Enterprise plan.</p>}</Panel>}
        </div>
      </div></>
  );
}
