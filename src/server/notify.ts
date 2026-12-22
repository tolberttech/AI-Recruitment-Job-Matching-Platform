import nodemailer, { type Transporter } from "nodemailer";
import { db } from "./db";
import { appUrl } from "./env";

export interface Mail { to: string; subject: string; text: string; attachments?: { filename: string; content: string; contentType: string }[] }

let transport: Transporter | undefined;
/** Sends email. Delivery problems are logged and never break the action that triggered them. */
export async function sendMail(mail: Mail): Promise<boolean> {
  if (!process.env.SMTP_URL) {
    if (process.env.NODE_ENV !== "test") console.info(`[email not configured] to=${mail.to} subject=${mail.subject}\n${process.env.NODE_ENV === "production" ? "" : mail.text}`);
    return false;
  }
  try {
    transport ??= nodemailer.createTransport(process.env.SMTP_URL, { connectionTimeout: 8000, socketTimeout: 10000 } as object);
    await transport.sendMail({ from: process.env.EMAIL_FROM, ...mail });
    return true;
  } catch (e) {
    console.error("[email failed]", mail.subject, (e as Error).message);
    return false;
  }
}

/** SMS adapter. Africa's Talking is implemented; add providers behind this function. */
export async function sendSms(to: string, message: string): Promise<boolean> {
  const { AFRICASTALKING_USERNAME: username, AFRICASTALKING_API_KEY: apiKey } = process.env;
  if (!username || !apiKey || !/^\+\d{8,15}$/.test(to)) return false;
  const host = username === "sandbox" ? "api.sandbox.africastalking.com" : "api.africastalking.com";
  try {
    const r = await fetch(`https://${host}/version1/messaging`, { method: "POST", headers: { apiKey, Accept: "application/json" }, body: new URLSearchParams({ username, to, message: message.slice(0, 300) }), signal: AbortSignal.timeout(8000) });
    return r.ok;
  } catch {
    return false;
  }
}

export interface Notice { type: string; title: string; body?: string; link?: string; sms?: boolean; attachments?: Mail["attachments"] }

/** In-app notification plus email (and SMS for urgent notices) by the user's preferences. */
export async function notify(userIds: string | string[], n: Notice) {
  const ids = [...new Set([userIds].flat())];
  if (!ids.length) return;
  const users = await db.user.findMany({ where: { id: { in: ids }, status: "ACTIVE" }, select: { id: true, email: true, name: true, phone: true, emailNotices: true, smsNotices: true } });
  await db.notification.createMany({ data: users.map((u) => ({ userId: u.id, type: n.type, title: n.title, body: n.body ?? "", link: n.link ?? "" })) });
  await Promise.all(users.flatMap((u) => [
    u.emailNotices && sendMail({ to: u.email, subject: n.title, attachments: n.attachments, text: `Hello ${u.name},\n\n${n.title}\n${n.body ? `\n${n.body}\n` : ""}${n.link ? `\nOpen: ${appUrl()}${n.link}\n` : ""}\nAI Talent Africa\nChange email settings: ${appUrl()}/settings` }),
    n.sms && u.smsNotices && u.phone && sendSms(u.phone, `AI Talent Africa: ${n.title}`),
  ]));
}

export const orgRecipients = async (orgId: string, roles: ("OWNER" | "ADMIN" | "RECRUITER")[] = ["OWNER", "ADMIN", "RECRUITER"]) =>
  (await db.orgMember.findMany({ where: { orgId, role: { in: roles } }, select: { userId: true } })).map((m) => m.userId);
