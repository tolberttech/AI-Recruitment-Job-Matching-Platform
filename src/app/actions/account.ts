"use server";
import { z } from "zod";
import { action, str } from "@/server/action";
import { cancelSubscription, startCheckout, type Subject } from "@/server/billing";
import { deleteAccount } from "@/server/candidates";
import { db } from "@/server/db";
import { AppError, notFound } from "@/server/errors";
import { currentUser, homeFor, loadOrg, requireOrg, requireUser } from "@/server/guard";
import { acceptInvite, onboard } from "@/server/orgs";
import { rateLimit } from "@/server/ratelimit";
import { getSettings } from "@/server/settings";
import { sendMail } from "@/server/notify";
import { audit } from "@/server/audit";

export const onboardAction = action(async (d) => {
  const user = await requireUser();
  const kind = z.enum(["CANDIDATE", "EMPLOYER", "AGENCY"], "Choose an account type").parse(d.kind);
  await onboard(user, { kind, countryCode: str(d.countryCode), orgName: str(d.orgName) });
  return { redirect: kind === "CANDIDATE" ? "/candidate/cv?welcome=1" : "/employer" };
});

export const acceptInviteAction = action(async (d) => {
  await acceptInvite(await requireUser(), str(d.token));
  return { message: "You have joined the team.", redirect: "/employer" };
});

export const saveAccount = action(async (d) => {
  const u = await requireUser();
  const v = z.object({ name: z.string().trim().min(2, "Enter your name").max(100), phone: z.union([z.literal(""), z.string().regex(/^\+\d{8,15}$/, "Use the international format, such as +231770000000")]) }).parse({ name: d.name, phone: str(d.phone).replace(/[\s()-]/g, "") });
  await db.user.update({ where: { id: u.id }, data: { name: v.name, phone: v.phone || null, emailNotices: d.emailNotices === "on", smsNotices: d.smsNotices === "on" } });
  return "Settings saved.";
});

export const deleteAccountAction = action(async (d) => {
  const u = await requireUser();
  if (str(d.confirm).trim().toLowerCase() !== u.email.toLowerCase()) throw new AppError("Type your email address exactly to confirm.");
  await deleteAccount(u.id);
  return { message: "Your account has been deleted.", redirect: "/" };
});

export const readNotifications = action(async () => {
  const u = await requireUser();
  await db.notification.updateMany({ where: { userId: u.id, readAt: null }, data: { readAt: new Date() } });
});

const ticket = z.object({ subject: z.string().trim().min(4, "Enter a subject").max(140), body: z.string().trim().min(10, "Describe the problem in a sentence or two").max(5000) });
export const openTicket = action(async (d) => {
  const u = await requireUser();
  await rateLimit(`ticket:${u.id}`, 10, 86_400);
  const v = ticket.parse(d);
  const priority = u.role === "EMPLOYER" && (await loadOrg()).ent.limits.prioritySupport;
  await db.supportTicket.create({ data: { userId: u.id, subject: v.subject, priority, messages: { create: { body: v.body } } } });
  const { supportEmail } = await getSettings();
  if (supportEmail) await sendMail({ to: supportEmail, subject: `Support ticket: ${v.subject}`, text: v.body });
  return "Your message has been sent. We will reply here and by email.";
});
export const replyTicket = action(async (d) => {
  const u = await requireUser();
  const t = await db.supportTicket.findFirst({ where: { id: str(d.id), userId: u.id } });
  if (!t) throw notFound("Ticket");
  const body = ticket.shape.body.parse(d.body);
  await db.supportTicket.update({ where: { id: t.id }, data: { status: "OPEN", messages: { create: { body } } } });
  return "Reply sent.";
});

export const submitReport = action(async (d) => {
  const u = await requireUser();
  await rateLimit(`report:${u.id}`, 20, 86_400);
  const v = z.object({ target: z.enum(["JOB", "ORGANIZATION", "CANDIDATE"]), targetId: z.string().min(1), reason: z.string().min(1, "Choose a reason").max(80), details: z.string().trim().max(3000).default("") }).parse(d);
  const where = { where: { id: v.targetId } };
  const exists = v.target === "JOB" ? await db.job.count(where) : v.target === "ORGANIZATION" ? await db.organization.count(where) : await db.candidateProfile.count(where);
  if (!exists) throw notFound("The item you are reporting");
  if (await db.report.count({ where: { reporterId: u.id, target: v.target, targetId: v.targetId, status: "OPEN" } })) throw new AppError("You have already reported this. We are reviewing it.");
  await db.report.create({ data: { ...v, reporterId: u.id } });
  if (v.target === "JOB") {
    // Three independent open reports take a posting down until a moderator has looked at it.
    const n = (await db.report.groupBy({ by: ["reporterId"], where: { target: "JOB", targetId: v.targetId, status: "OPEN" } })).length;
    if (n >= 3 && (await db.job.updateMany({ where: { id: v.targetId, status: "PUBLISHED" }, data: { status: "PENDING_REVIEW" } })).count) await audit(null, "job.held_after_reports", v.targetId, { reports: n });
  }
  return "Thank you. Our moderators will review this.";
});

async function payer(): Promise<{ subject: Subject; payerLabel: string; email: string; countryCode: string | null; returnPath: string }> {
  const u = await requireUser();
  if (u.role === "EMPLOYER") {
    const c = await requireOrg("ADMIN");
    return { subject: { orgId: c.org.id }, payerLabel: c.org.name, email: u.email, countryCode: c.org.countryCode, returnPath: "/employer/billing" };
  }
  if (u.role !== "CANDIDATE") throw new AppError("This account cannot buy a plan.");
  return { subject: { userId: u.id }, payerLabel: u.name, email: u.email, countryCode: u.countryCode, returnPath: "/candidate/billing" };
}
export const checkout = action(async (d) => {
  const p = await payer();
  await rateLimit(`checkout:${p.email}`, 20, 3600);
  const { url } = await startCheckout({ ...p, planCode: str(d.planCode), interval: d.interval === "YEAR" ? "YEAR" : "MONTH", provider: str(d.provider) });
  return { redirect: url };
});
export const changeRenewal = action(async (d) => {
  const p = await payer();
  await cancelSubscription(p.subject, d.resume === "1");
  return d.resume === "1" ? "Renewal reminders are on again." : "Cancelled. You keep access until the end of the period.";
});
export const submitManualPayment = action(async (d) => {
  const p = await payer();
  const txn = z.string().trim().min(4, "Enter the transaction ID from your mobile money message").max(80).parse(d.txn);
  if (await db.payment.count({ where: { provider: "mobile_money", externalId: txn } })) throw new AppError("That transaction ID was already submitted.");
  const r = await db.payment.updateMany({ where: { reference: str(d.reference), provider: "mobile_money", status: "PENDING", ...p.subject }, data: { status: "AWAITING_CONFIRMATION", externalId: txn } });
  if (!r.count) throw notFound("Payment");
  return { message: "Thank you. We will confirm your payment and activate the plan.", redirect: p.returnPath };
});

export const goHome = async () => { const u = await currentUser(); return u ? homeFor(u) : "/login"; };
