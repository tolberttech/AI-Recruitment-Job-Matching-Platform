"use server";
import { action, str } from "@/server/action";
import * as a from "@/server/admin";
import { db } from "@/server/db";
import { requireAdmin } from "@/server/guard";
import { moderateJob } from "@/server/jobs";
import { notify } from "@/server/notify";
import { z } from "zod";
import { FACTORS } from "@/domain/matching";

export const moderate = action(async (d) => { await moderateJob(await requireAdmin(), str(d.id), d.do === "approve", str(d.note)); return d.do === "approve" ? "Job approved." : "Job rejected."; });
export const sponsor = action(async (d) => { await a.sponsorJob(await requireAdmin(), str(d.id), z.coerce.number().int().min(0).max(365).parse(d.days)); return "Sponsorship updated."; });
export const userStatus = action(async (d) => { await a.setUserStatus(await requireAdmin(), str(d.id), d.do === "suspend", str(d.reason)); return "User updated."; });
export const orgStatus = action(async (d) => { await a.setOrgStatus(await requireAdmin(), str(d.id), d.do === "suspend", str(d.reason)); return "Organisation updated."; });
export const verification = action(async (d) => { await a.decideVerification(await requireAdmin(), str(d.id), d.do === "approve", str(d.reason)); return "Decision saved."; });
export const report = action(async (d) => { await a.resolveReport(await requireAdmin(), str(d.id), d.do === "action" ? "ACTIONED" : "DISMISSED", str(d.resolution)); return "Report closed."; });
export const plan = action(async (d) => { const { code, ...rest } = d; await a.savePlan(await requireAdmin(), str(code), rest); return "Plan saved."; });
export const planPrice = action(async (d) => { const u = await requireAdmin(); if (d.remove) { await db.planPrice.delete({ where: { id: str(d.remove) } }); return "Local price removed."; } await a.savePlanPrice(u, d); return "Local price saved."; });
export const grant = action(async (d) => { await a.grantPlan(await requireAdmin(), d); return "Plan activated."; });
export const manualPayment = action(async (d) => { await a.decideManualPayment(await requireAdmin(), str(d.id), d.do === "confirm"); return "Payment updated."; });
export const settings = action(async (d) => { await a.saveSettings(await requireAdmin(), d); return "Settings saved."; });
export const defaultWeights = action(async (d) => { await a.saveDefaultWeights(await requireAdmin(), Object.fromEntries(Object.keys(FACTORS).map((k) => [k, d[k]]))); return "Default weights saved."; });
export const country = action(async (d) => { await a.saveCountry(await requireAdmin(), d); return "Country saved."; });
export const category = action(async (d) => { await a.saveCategory(await requireAdmin(), str(d.name), str(d.id) || undefined); return "Category saved."; });
export const ticketReply = action(async (d) => {
  await requireAdmin();
  const t = await db.supportTicket.findUniqueOrThrow({ where: { id: str(d.id) } });
  if (d.do === "close") { await db.supportTicket.update({ where: { id: t.id }, data: { status: "CLOSED" } }); return "Ticket closed."; }
  const body = z.string().trim().min(2, "Write a reply").max(5000).parse(d.body);
  await db.supportTicket.update({ where: { id: t.id }, data: { status: "ANSWERED", messages: { create: { staff: true, body } } } });
  await notify(t.userId, { type: "support", title: `Reply to: ${t.subject}`, body, link: "/support" });
  return "Reply sent.";
});
