import { db } from "./db";
import { notify, orgRecipients } from "./notify";
import { formatInZone } from "@/domain/calendar";
import { jobsForCandidate } from "./matching";
import { searchJobs, searchSchema } from "./jobs";
import { getSettings } from "./settings";
import { parseLimits } from "@/domain/billing";

const HOUR = 3_600_000, DAY = 24 * HOUR;

/** Each task is safe to run repeatedly: rows are claimed before anything is sent. */
export const tasks = {
  async reminders() {
    const due = await db.interview.findMany({ where: { reminderSentAt: null, status: { in: ["SCHEDULED", "CONFIRMED"] }, startsAt: { gt: new Date(), lt: new Date(Date.now() + DAY) } }, include: { application: { include: { job: true, profile: true } } }, take: 500 });
    let sent = 0;
    for (const i of due) {
      if (!(await db.interview.updateMany({ where: { id: i.id, reminderSentAt: null }, data: { reminderSentAt: new Date() } })).count) continue;
      const base = { type: "interview", title: `Interview reminder: ${i.application.job.title}`, body: `${formatInZone(i.startsAt, i.timezone)}\n${i.meetingUrl || i.location}`, sms: true };
      await notify(i.application.profile.userId, { ...base, link: `/candidate/applications/${i.applicationId}` });
      await notify(i.createdById, { ...base, sms: false, link: `/employer/interviews/${i.id}` });
      sent++;
    }
    return sent;
  },

  async alerts() {
    const now = Date.now();
    const list = await db.savedSearch.findMany({ where: { OR: [{ frequency: "DAILY", lastRunAt: { lt: new Date(now - 23 * HOUR) } }, { frequency: "WEEKLY", lastRunAt: { lt: new Date(now - 7 * DAY + HOUR) } }] }, include: { profile: { include: { user: { include: { subscription: { include: { plan: true } } } } } } }, take: 1000 });
    let sent = 0;
    for (const s of list) {
      if (!(await db.savedSearch.updateMany({ where: { id: s.id, lastRunAt: s.lastRunAt }, data: { lastRunAt: new Date() } })).count) continue;
      const params = new URLSearchParams(s.query);
      const q = searchSchema.parse(Object.fromEntries([...new Set(params.keys())].map((k) => [k, params.getAll(k).length > 1 ? params.getAll(k) : params.get(k)!])));
      const { jobs } = await searchJobs({ ...q, page: 1, sort: "newest" }, s.lastRunAt);
      if (!jobs.length) continue;
      let lines = jobs.slice(0, 8).map((j) => `${j.title}, ${j.org.name}`);
      const sub = s.profile.user.subscription;
      if (sub && sub.status !== "EXPIRED" && sub.currentPeriodEnd > new Date() && parseLimits(sub.plan.limits).premiumAlerts) {
        // Premium alerts add the person's own match score.
        const scores = new Map((await jobsForCandidate(s.profileId, 200, s.lastRunAt)).map((m) => [m.job.id, m.match.score]));
        lines = [...jobs].sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0)).slice(0, 8).map((j) => `${j.title}, ${j.org.name}${scores.has(j.id) ? ` (${scores.get(j.id)}% match)` : ""}`);
      }
      await notify(s.profile.userId, { type: "alert", title: `${jobs.length === 1 ? "1 new job" : `${jobs.length} new jobs`} for "${s.name}"`, body: lines.join("\n"), link: `/jobs?${s.query}` });
      sent++;
    }
    return sent;
  },

  async expire() {
    const now = new Date();
    const jobs = await db.job.updateManyAndReturn({ where: { status: "PUBLISHED", expiresAt: { lte: now } }, data: { status: "EXPIRED" } });
    for (const j of jobs) await notify(await orgRecipients(j.orgId, ["OWNER", "ADMIN"]), { type: "job", title: `${j.title} has expired`, body: "Publish it again if you are still hiring.", link: `/employer/jobs/${j.id}` });
    const subs = await db.subscription.updateManyAndReturn({ where: { status: { not: "EXPIRED" }, currentPeriodEnd: { lte: now } }, data: { status: "EXPIRED" } });
    const soon = await db.subscription.updateManyAndReturn({ where: { status: { in: ["ACTIVE", "TRIALING"] }, reminderSentAt: null, currentPeriodEnd: { gt: now, lt: new Date(now.getTime() + 5 * DAY) } }, data: { reminderSentAt: now } });
    for (const [rows, title] of [[subs, "Your subscription has ended"], [soon, "Your subscription ends soon"]] as const)
      for (const s of rows) await notify(s.orgId ? await orgRecipients(s.orgId, ["OWNER", "ADMIN"]) : s.userId!, { type: "billing", title, body: "Renew to keep your current plan.", link: s.orgId ? "/employer/billing" : "/candidate/billing" });
    return jobs.length + subs.length + soon.length;
  },

  /** Data retention: closed applications, old notifications and spent security records. */
  async retention() {
    const { retentionDays } = await getSettings();
    const cut = new Date(Date.now() - retentionDays * DAY);
    const r = await db.$transaction([
      db.application.deleteMany({ where: { stage: { kind: { in: ["REJECTED", "WITHDRAWN"] } }, stageSince: { lt: cut } } }),
      db.notification.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 180 * DAY) } } }),
      db.jobView.deleteMany({ where: { viewedAt: { lt: new Date(Date.now() - 180 * DAY) } } }),
      db.rateLimitHit.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
      db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
      db.verification.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
      db.orgInvite.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 30 * DAY) } } }),
    ]);
    return r.reduce((s, x) => s + x.count, 0);
  },
};
