import { createHmac } from "node:crypto";
import { Document as Docx, Packer, Paragraph } from "docx";
import { createCanvas } from "@napi-rs/canvas";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db";
import { z } from "zod";
import { runAi } from "@/server/ai/run";
import { setAiProvider, type AiProvider } from "@/server/ai/provider";
import * as admin from "@/server/admin";
import * as apps from "@/server/applications";
import { orgMetrics } from "@/server/analytics";
import * as assist from "@/server/assistants";
import { confirmPayment, entitlements, settle, startCheckout } from "@/server/billing";
import * as cand from "@/server/candidates";
import { tasks } from "@/server/cron";
import * as interviews from "@/server/interviews";
import * as jobs from "@/server/jobs";
import { candidatesForJob, jobsForCandidate } from "@/server/matching";
import * as orgs from "@/server/orgs";
import { getGateway } from "@/server/payments";
import { rateLimit } from "@/server/ratelimit";
import { sniff } from "@/server/extract";
import type { ParsedCv } from "@/domain/cv";
import { SAMPLE_CV } from "../fixtures";
import { candidate, employer, JOB, liveJob, pdf, reset, settled, user } from "./helpers";

beforeEach(reset);
afterEach(() => { setAiProvider(undefined); vi.unstubAllGlobals(); });
const applyTo = (c: Awaited<ReturnType<typeof candidate>>, jobId: string, o = {}) => apps.apply(c.user, c.profileId, { jobId, documentId: null, coverLetter: "", aiAssisted: false, reviewed: false, source: "search", ...o });
const stage = (orgId: string, kind: "SHORTLISTED" | "HIRED" | "REJECTED" | "WITHDRAWN") => db.pipelineStage.findFirstOrThrow({ where: { orgId, kind } });

describe("CV upload", () => {
  const upload = async (c: Awaited<ReturnType<typeof candidate>>, data: Buffer) => cand.uploadDocument({ userId: c.user.id, profileId: c.profileId, kind: "CV", data, type: sniff(data)!, filename: "cv" });
  it("parses PDF and DOCX, and changes nothing until the candidate saves", async () => {
    const c = await candidate("New Person", { fill: false });
    const docx = await Packer.toBuffer(new Docx({ sections: [{ children: SAMPLE_CV.split("\n").map((t) => new Paragraph(t)) }] }));
    for (const data of [await pdf(SAMPLE_CV), Buffer.from(docx)]) {
      const d = await upload(c, data);
      const a = await db.cvAnalysis.findUniqueOrThrow({ where: { documentId: d.id } });
      const cv = a.extracted as unknown as ParsedCv;
      expect(a.engine).toBe("local");
      expect(cv.experiences.map((e) => e.title)).toEqual(["Finance Officer", "Accounts Assistant"]);
      expect(cv.education[0].institution).toBe("University of Liberia");
    }
    expect((await cand.fullProfile(c.profileId)).skills).toHaveLength(0);
  });
  it("reads a scanned PDF with OCR", async () => {
    const c = await candidate("Scan Person", { fill: false });
    const canvas = createCanvas(1240, 700), g = canvas.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, 1240, 700); g.fillStyle = "#000"; g.font = "34px sans-serif";
    ["Jane Sample", "WORK EXPERIENCE", "Finance Officer, Hope Foundation", "March 2020 - Present", "SKILLS", "QuickBooks, Payroll, Budgeting"].forEach((l, i) => g.fillText(l, 60, 80 + i * 70));
    const d = await PDFDocument.create(), img = await d.embedPng(canvas.toBuffer("image/png"));
    d.addPage([620, 350]).drawImage(img, { x: 0, y: 0, width: 620, height: 350 });
    const doc = await upload(c, Buffer.from(await d.save()));
    expect(doc.usedOcr).toBe(true);
    expect(doc.extractedText).toMatch(/QuickBooks/);
  });
  it("identifies files by content, not name", () => {
    expect(sniff(Buffer.from("<html><script>alert(1)</script></html>"))).toBeNull();
    expect(sniff(Buffer.from("MZ executable content here"))).toBeNull();
  });
});

describe("external AI", () => {
  const fake = (data: unknown): AiProvider & { calls: string[] } => {
    const calls: string[] = [];
    return { id: "fake", model: "m1", calls, generate: async ({ prompt, schema }) => { calls.push(prompt); return { data: schema.parse(data), model: "m1", inputTokens: 1000, outputTokens: 100 }; } };
  };
  const invented: ParsedCv = { headline: "", summary: "", phone: "", city: "", skills: ["QuickBooks", "Kubernetes"], experiences: [{ title: "Finance Officer", company: "Hope Relief Foundation", location: "", start: "2020-03", end: "", current: true, description: "" }, { title: "CEO", company: "Globex", location: "", start: "2001-01", end: "2005-01", current: false, description: "" }], education: [], certifications: [{ name: "Chartered Wizard", issuer: "", year: null }], languages: [] };

  it("never receives a CV without consent", async () => {
    const p = fake(invented); setAiProvider(p);
    const c = await candidate();
    await db.subscription.create({ data: { userId: c.user.id, planCode: "seeker-premium", status: "ACTIVE", currentPeriodEnd: new Date(Date.now() + 1e9) } });
    const data = await pdf(SAMPLE_CV);
    await cand.uploadDocument({ userId: c.user.id, profileId: c.profileId, kind: "CV", data, type: sniff(data)!, filename: "cv" });
    expect(p.calls).toHaveLength(0);
  });
  it("cannot add invented facts, and credits are metered", async () => {
    const c = await candidate();
    await db.candidateProfile.update({ where: { id: c.profileId }, data: { aiConsentAt: new Date() } });
    await db.subscription.create({ data: { userId: c.user.id, planCode: "seeker-premium", status: "ACTIVE", currentPeriodEnd: new Date(Date.now() + 1e9) } });
    let n = 0;
    const p: AiProvider = { id: "fake", model: "m1", generate: async ({ schema }) => ({ data: schema.parse(n++ ? { issues: ["x"], suggestions: ["y"] } : invented), model: "m1", inputTokens: 1000, outputTokens: 100 }) };
    setAiProvider(p);
    const data = await pdf(SAMPLE_CV);
    const d = await cand.uploadDocument({ userId: c.user.id, profileId: c.profileId, kind: "CV", data, type: sniff(data)!, filename: "cv" });
    const a = await db.cvAnalysis.findUniqueOrThrow({ where: { documentId: d.id } }), cv = a.extracted as unknown as ParsedCv;
    expect(a.engine).toBe("fake:m1");
    expect(cv.skills).toEqual(["QuickBooks"]);
    expect(cv.experiences.map((e) => e.title)).toEqual(["Finance Officer"]);
    expect(cv.certifications).toEqual([]);
    expect(await db.aiUsage.count({ where: { ok: true } })).toBe(2);
    // Two credits are now used, so the next run falls back.
    expect((await cand.analyseCv(c.user.id, d.id)).engine).toBe("local");
  });
  it("cannot exceed the plan with parallel requests, and returns credits for failed calls", async () => {
    const e = await employer();
    const call = () => runAi({ feature: "insights", userId: e.user.id, billTo: { orgId: e.org.id }, schema: z.object({ a: z.string() }), task: "t", prompt: "p", local: () => ({ a: "local" }) });
    setAiProvider({ id: "bad", model: "m", generate: async () => { throw new Error("down"); } });
    await Promise.all([call(), call(), call()]);
    setAiProvider({ id: "fake", model: "m", generate: async ({ schema }) => ({ data: schema.parse({ a: "ai" }), model: "m", inputTokens: 1, outputTokens: 1 }) });
    const r = await Promise.all(Array.from({ length: 9 }, call));
    expect(r.filter((x) => x.engine === "fake:m")).toHaveLength(5);
  });
  it("falls back when the provider fails and drops quotes the candidate never wrote", async () => {
    const e = await employer(), c = await candidate(), j = await liveJob(e), a = await applyTo(c, j.id);
    await db.candidateProfile.update({ where: { id: c.profileId }, data: { aiConsentAt: new Date() } });
    setAiProvider({ id: "bad", model: "m", generate: async () => { throw new Error("down"); } });
    expect((await assist.screenApplication(e.user.id, e.org.id, e.ent, a.id)).engine).toBe("local");
    const p = fake({ overview: "ok", evidence: [{ requirement: "QuickBooks", finding: "Met", quote: "Processed payroll for 42 staff using QuickBooks" }, { requirement: "Financial Reporting", finding: "Met", quote: "Led reporting for the World Bank" }], missingInformation: [], interviewQuestions: [] });
    setAiProvider(p);
    const s = await assist.screenApplication(e.user.id, e.org.id, e.ent, a.id);
    expect(s.evidence.map((x) => x.finding)).toEqual(["Met", "Not evidenced"]);
    expect(p.calls[0]).not.toContain(c.user.name);
    expect(p.calls[0]).not.toContain(c.user.email);
    expect((await db.application.findUniqueOrThrow({ where: { id: a.id }, include: { stage: true } })).stage.kind).toBe("APPLIED");
  });
});

describe("jobs", () => {
  it("publishes for verified employers and holds for unverified or risky ones", async () => {
    expect((await liveJob(await employer("Good"))).status).toBe("PUBLISHED");
    expect((await liveJob(await employer("Newbie", { verified: false }), { title: "Office Clerk" })).status).toBe("PENDING_REVIEW");
    const scam = await liveJob(await employer("Scam"), { title: "Agent", description: "Earn money abroad quickly with our agency. Applicants must pay a registration fee of $50 before interview." } as never);
    expect(scam.status).toBe("PENDING_REVIEW");
    expect(scam.riskScore).toBeGreaterThanOrEqual(60);
  });
  it("detects duplicates across employers and re-screens edits", async () => {
    const a = await employer("One"), b = await employer("Two");
    const j = await liveJob(a);
    expect(JSON.stringify((await liveJob(b)).riskFlags)).toContain("duplicate");
    const edited = await jobs.saveJob(a, { ...JOB, description: `${JOB.description} Send a processing fee payment to our WhatsApp.` }, j.id);
    expect(edited.status).toBe("PENDING_REVIEW");
  });
  it("enforces plan limits even for simultaneous requests", async () => {
    const e = await employer();
    const drafts = await Promise.all([1, 2, 3, 4].map((n) => jobs.saveJob(e, { ...JOB, title: `Role ${n}`, city: `City ${n}` })));
    const r = await settled(drafts.map((d) => jobs.submitJob(e, d.id)));
    expect(r.ok).toBe(2);
    expect(r.failed[0]).toMatch(/allows 2 active job postings/);
  });
  it("searches by keyword, meaning and filters; hides suspended employers", async () => {
    const e = await employer();
    await liveJob(e);
    await liveJob(e, { title: "Truck Driver", description: "Drive heavy vehicles between the mine and the port following every road safety rule.", responsibilities: "", requiredSkills: "Driving", preferredSkills: "", city: "Buchanan" });
    const t = async (s: object) => (await jobs.searchJobs(jobs.searchSchema.parse(s))).jobs.map((x) => x.title);
    expect(await t({ q: "finance" })).toEqual(["Senior Finance Officer"]);
    expect(await t({ q: "accountant bookkeeping payroll for charity", mode: "semantic" })).toEqual(["Senior Finance Officer"]);
    expect(await t({ q: "accountant bookkeeping payroll for charity" })).toEqual([]);
    expect(await t({ city: "buchanan" })).toEqual(["Truck Driver"]);
    expect(await t({ skills: "quick books" })).toEqual(["Senior Finance Officer"]);
    expect(await t({ country: "NG" })).toEqual([]);
    expect(await t({ q: "'; DROP TABLE \"Job\"; --" })).toEqual([]);
    await db.organization.update({ where: { id: e.org.id }, data: { status: "SUSPENDED" } });
    expect(await t({})).toEqual([]);
  });
  it("only lets an organisation touch its own jobs", async () => {
    const a = await employer("Org A"), b = await employer("Org B"), j = await liveJob(a);
    await expect(jobs.saveJob(b, JOB, j.id)).rejects.toThrow(/not found/);
    await expect(jobs.closeJob(b.org.id, j.id)).rejects.toThrow(/not found/);
  });
});

describe("matching", () => {
  it("recommends in both directions and respects visibility", async () => {
    const e = await employer(), j = await liveJob(e), open = await candidate("Open Person", { searchable: true }), hidden = await candidate("Hidden Person");
    const full = await db.job.findUniqueOrThrow({ where: { id: j.id }, include: { skills: true } });
    const ids = (await candidatesForJob(full)).map((x) => x.profile.id);
    expect(ids).toEqual([open.profileId]);
    const rec = await jobsForCandidate(hidden.profileId);
    expect(rec[0].match.score).toBeGreaterThanOrEqual(80);
    expect(rec[0].match.reasons.length).toBeGreaterThan(1);
  });
});

describe("applications and privacy", () => {
  it("reveals identity only after an application and hides it again after withdrawal", async () => {
    const e = await employer(), other = await employer("Other"), c = await candidate("Mariama Sample"), j = await liveJob(e);
    await db.user.update({ where: { id: c.user.id }, data: { phone: "+231770000000" } });
    await expect(cand.candidateForOrg(e.org.id, c.profileId)).rejects.toThrow(/not found/);
    const data = await pdf(SAMPLE_CV);
    const doc = await cand.uploadDocument({ userId: c.user.id, profileId: c.profileId, kind: "CV", data, type: sniff(data)!, filename: "cv.pdf" });
    expect(await cand.authorisedDocument(e.user, doc.id)).toBeNull();
    const a = await applyTo(c, j.id, { documentId: doc.id });
    expect(await cand.candidateForOrg(e.org.id, c.profileId)).toMatchObject({ name: "Mariama Sample", email: null, phone: null });
    await db.candidateProfile.update({ where: { id: c.profileId }, data: { showEmail: true, visibility: "SEARCHABLE" } });
    expect((await cand.candidateForOrg(e.org.id, c.profileId)).email).toBe(c.user.email);
    expect(await cand.candidateForOrg(other.org.id, c.profileId)).toMatchObject({ name: "Mariama S.", email: null });
    expect(await cand.authorisedDocument(e.user, doc.id)).not.toBeNull();
    expect(await cand.authorisedDocument(other.user, doc.id)).toBeNull();
    await expect(apps.orgApplication(other.org.id, a.id)).rejects.toThrow(/not found/);
    await apps.withdraw(c.user, c.profileId, a.id);
    expect(await cand.authorisedDocument(e.user, doc.id)).toBeNull();
    await expect(apps.moveStage(e.user, e.org.id, a.id, (await stage(e.org.id, "SHORTLISTED")).id)).rejects.toThrow(/withdrawn/);
  });
  it("blocks duplicates, unreviewed AI text and someone else's CV", async () => {
    const e = await employer(), c = await candidate(), d = await candidate("Second"), j = await liveJob(e);
    await expect(applyTo(c, j.id, { aiAssisted: true })).rejects.toThrow(/reviewed/);
    const doc = await db.document.create({ data: { profileId: d.profileId, kind: "CV", filename: "x", mime: "x", size: 1, storageKey: "k" } });
    await expect(applyTo(c, j.id, { documentId: doc.id })).rejects.toThrow(/not found/);
    await applyTo(c, j.id);
    await expect(applyTo(c, j.id)).rejects.toThrow(/already applied/);
  });
  it("records who moved a candidate, notifies them, and measures outcomes", async () => {
    const e = await employer(), other = await employer("Other"), c = await candidate(), j = await liveJob(e), a = await applyTo(c, j.id);
    await expect(apps.moveStage(other.user, other.org.id, a.id, (await stage(other.org.id, "HIRED")).id)).rejects.toThrow(/not found/);
    await expect(apps.moveStage(e.user, e.org.id, a.id, (await stage(other.org.id, "HIRED")).id)).rejects.toThrow(/not found/);
    await expect(apps.moveStage(e.user, e.org.id, a.id, (await stage(e.org.id, "WITHDRAWN")).id)).rejects.toThrow(/Only the candidate/);
    await apps.moveStage(e.user, e.org.id, a.id, (await stage(e.org.id, "SHORTLISTED")).id, "private reason");
    await apps.moveStage(e.user, e.org.id, a.id, (await stage(e.org.id, "HIRED")).id);
    const ev = await db.applicationEvent.findMany({ where: { applicationId: a.id, type: "stage" } });
    expect(ev.every((x) => x.actorId === e.user.id)).toBe(true);
    const notes = await db.notification.findMany({ where: { userId: c.user.id } });
    expect(notes.some((n) => n.title.includes("Hired"))).toBe(true);
    expect(JSON.stringify(notes)).not.toContain("private reason");
    const m = await orgMetrics(e.org.id);
    expect(m).toMatchObject({ applications: 1, hired: 1, shortlisted: 1, medianDaysToHire: 0 });
    expect((await orgMetrics(other.org.id)).applications).toBe(0);
  });
  it("customises stages but protects required ones", async () => {
    const e = await employer();
    await apps.updateStages(e.org.id, e.ent, { do: "add", name: "Panel interview", kind: "INTERVIEW_COMPLETED" });
    const s = await db.pipelineStage.findMany({ where: { orgId: e.org.id }, orderBy: { position: "asc" } });
    expect(s).toHaveLength(13);
    expect(s[s.findIndex((x) => x.name === "Interview Completed") + 1].name).toBe("Panel interview");
    await expect(apps.updateStages(e.org.id, e.ent, { do: "remove", id: s[0].id })).rejects.toThrow(/required/);
  });
});

describe("interviews", () => {
  const slot = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString().slice(0, 16);
  it("schedules, prevents clashes, reminds once and records scorecards", async () => {
    const e = await employer(), other = await employer("Other"), c = await candidate(), j = await liveJob(e), a = await applyTo(c, j.id);
    const input = { startsAt: slot(20), timezone: "Africa/Monrovia", durationMin: 45, format: "ONLINE", criteria: "Excel\nReporting" };
    await expect(interviews.scheduleInterview(other.user, other.org.id, other.ent, a.id, input)).rejects.toThrow(/not found/);
    const i = await interviews.scheduleInterview(e.user, e.org.id, e.ent, a.id, input);
    expect(i.meetingUrl).toMatch(/^https:\/\//);
    expect((await apps.orgApplication(e.org.id, a.id)).stage.kind).toBe("INTERVIEW_SCHEDULED");
    await expect(interviews.scheduleInterview(e.user, e.org.id, e.ent, a.id, input)).rejects.toThrow(/already has an interview/);
    await expect(interviews.scheduleInterview(e.user, e.org.id, e.ent, a.id, { ...input, startsAt: "2020-01-01T10:00" })).rejects.toThrow(/future/);
    await interviews.respondInterview(c.profileId, i.id, true, "");
    expect([await tasks.reminders(), await tasks.reminders()]).toEqual([1, 0]);
    await expect(interviews.saveScorecard(e.user, e.org.id, i.id, { ratings: { Excel: 4 }, recommendation: "Advance", evidence: "Built a working budget model during the exercise." })).rejects.toThrow();
    await interviews.saveScorecard(e.user, e.org.id, i.id, { ratings: { Excel: 4, Reporting: 5 }, recommendation: "Advance", evidence: "Built a working budget model during the exercise." });
    // A recommendation is advice: it does not move the application.
    expect((await apps.orgApplication(e.org.id, a.id)).stage.kind).toBe("INTERVIEW_SCHEDULED");
  });
});

describe("billing", () => {
  const sub = (e: Awaited<ReturnType<typeof employer>>) => ({ subject: { orgId: e.org.id }, payerLabel: "Org", email: "a@b.co", interval: "MONTH" as const, returnPath: "/employer/billing" });
  it("offers only gateways that are configured and enabled for the country", async () => {
    const e = await employer();
    await expect(startCheckout({ ...sub(e), countryCode: "NG", planCode: "employer-pro", provider: "stripe" })).rejects.toThrow(/not available/);
    await expect(startCheckout({ ...sub(e), countryCode: "LR", planCode: "seeker-premium", provider: "mobile_money" })).rejects.toThrow(/different account/);
    await expect(startCheckout({ ...sub(e), countryCode: "LR", planCode: "agency", provider: "mobile_money" })).rejects.toThrow(/Contact us/);
  });
  it("activates once, and rejects the wrong amount", async () => {
    const e = await employer();
    const { reference } = await startCheckout({ ...sub(e), countryCode: "LR", planCode: "employer-pro", provider: "mobile_money" });
    const p = await db.payment.findUniqueOrThrow({ where: { reference } });
    await settle(p, { status: "succeeded", amount: 100, currency: "USD" });
    expect((await entitlements({ orgId: e.org.id })).status).toBe("TRIALING");
    await Promise.all([1, 2, 3].map(() => settle(p, { status: "succeeded", amount: p.amount, currency: "USD" })));
    const ent = await entitlements({ orgId: e.org.id });
    expect(ent.status).toBe("ACTIVE");
    expect((ent.endsAt!.getTime() - Date.now()) / 86_400_000).toBeLessThan(32);
  });
  it("confirms a Paystack payment with the gateway, not the browser", async () => {
    const e = await employer();
    const f = vi.fn(async (url: string | URL | Request) => Response.json(String(url).includes("initialize") ? { data: { authorization_url: "https://checkout.paystack.com/x" } } : { data: { status: "success", amount: 7900, currency: "USD", id: 9 } }));
    vi.stubGlobal("fetch", f);
    const c = await startCheckout({ ...sub(e), countryCode: "NG", planCode: "employer-pro", provider: "paystack" });
    expect(c.url).toContain("paystack");
    expect((await confirmPayment(c.reference))!.status).toBe("SUCCEEDED");
    expect(String(f.mock.calls[1][0])).toContain(`/transaction/verify/${c.reference}`);
  });
  it("rejects forged webhooks", () => {
    const body = JSON.stringify({ data: { reference: "ata_1", tx_ref: "ata_1", object: { client_reference_id: "ata_1" } } });
    const h = (o: Record<string, string>) => new Headers(o);
    const ps = getGateway("paystack")!, st = getGateway("stripe")!, fl = getGateway("flutterwave")!;
    expect(ps.webhook!(body, h({ "x-paystack-signature": "bad" }))).toBeNull();
    expect(ps.webhook!(body, h({ "x-paystack-signature": createHmac("sha512", "sk_test_x").update(body).digest("hex") }))).toBe("ata_1");
    const t = Math.floor(Date.now() / 1000), sig = (ts: number) => `t=${ts},v1=${createHmac("sha256", "whsec_z").update(`${ts}.${body}`).digest("hex")}`;
    expect(st.webhook!(body, h({ "stripe-signature": sig(t) }))).toBe("ata_1");
    expect(st.webhook!(body, h({ "stripe-signature": sig(t - 9999) }))).toBeNull();
    expect(st.webhook!(body + " ", h({ "stripe-signature": sig(t) }))).toBeNull();
    expect([fl.webhook!(body, h({})), fl.webhook!(body, h({ "verif-hash": "flw-hash" }))]).toEqual([null, "ata_1"]);
  });
  it("removes access when a period ends, even before the cron runs", async () => {
    const e = await employer();
    await db.subscription.update({ where: { orgId: e.org.id }, data: { currentPeriodEnd: new Date(Date.now() - 1000) } });
    const ent = await entitlements({ orgId: e.org.id });
    expect(ent.limits.activeJobs).toBe(0);
    await expect(jobs.saveJob({ ...e, ent }, JOB).then((j) => jobs.submitJob({ ...e, ent }, j.id))).rejects.toThrow(/no active plan/);
    expect(await tasks.expire()).toBe(1);
  });
});

describe("organisations", () => {
  it("limits seats, binds invitations to an address, and keeps an owner", async () => {
    const e = await employer(), u = await user("Colleague"), stranger = await user("Stranger");
    const inv = await orgs.invite(e.user, e.org, e.ent, u.email, "RECRUITER"), token = inv.url.split("/").pop()!;
    await expect(orgs.invite(e.user, e.org, e.ent, "third@example.com", "VIEWER")).rejects.toThrow(/allows 2 team members/);
    await expect(orgs.acceptInvite({ ...stranger, role: null }, token)).rejects.toThrow(/was sent to/);
    await orgs.acceptInvite({ ...u, role: null }, token);
    await expect(orgs.acceptInvite({ ...u, role: null }, token)).rejects.toThrow(/expired|used/);
    const owner = await db.orgMember.findFirstOrThrow({ where: { orgId: e.org.id, role: "OWNER" } });
    await expect(orgs.changeMember(e.user, e.org.id, owner.id, "REMOVE")).rejects.toThrow(/at least one owner/);
    await expect(orgs.changeMember(u, e.org.id, owner.id, "VIEWER")).rejects.toThrow(/Only an owner/);
  });
  it("tracks agency placements for hired candidates only", async () => {
    const g = await employer("Agency", { kind: "AGENCY" }), c = await candidate();
    await orgs.saveClient(g.org.id, g.ent, { name: "Client One", feePercent: "10" });
    await expect(orgs.saveClient(g.org.id, g.ent, { name: "Client Two" })).rejects.toThrow(/allows 1 clients/);
    const j = await liveJob(g), a = await applyTo(c, j.id), v = { startDate: "2027-01-01", salary: "900", currency: "USD", feeAmount: "90" };
    await expect(orgs.recordPlacement(g.org.id, a.id, v)).rejects.toThrow(/Hired/);
    await apps.moveStage(g.user, g.org.id, a.id, (await stage(g.org.id, "HIRED")).id);
    await orgs.recordPlacement(g.org.id, a.id, v);
    await expect(orgs.recordPlacement(g.org.id, a.id, v)).rejects.toThrow(/already/);
  });
});

describe("candidate assistant", () => {
  it("answers from real data and flags skills a letter should not claim", async () => {
    const e = await employer(), c = await candidate(), j = await liveJob(e);
    await assist.askAssistant(c.user.id, c.profileId, "Find jobs that match my qualifications");
    const m = await db.assistantMessage.findFirstOrThrow({ where: { role: "assistant" } });
    expect(m.content).toContain("Senior Finance Officer");
    expect(m.content).toContain(j.id);
    await expect(assist.coverLetter(c.user.id, c.profileId, j.id)).rejects.toThrow(/not included/);
    await db.subscription.create({ data: { userId: c.user.id, planCode: "seeker-premium", status: "ACTIVE", currentPeriodEnd: new Date(Date.now() + 1e9) } });
    const l = await assist.coverLetter(c.user.id, c.profileId, j.id);
    expect(l.data.letter).toContain("Hope Relief Foundation");
    expect(l.warnings).toEqual([]);
    expect(assist.unsupportedSkills("I am an expert in Kubernetes", await cand.fullProfile(c.profileId))).toEqual(["Kubernetes"]);
  });
});

describe("platform", () => {
  it("sends saved-search alerts once per period", async () => {
    const c = await candidate(), e = await employer();
    await db.savedSearch.create({ data: { profileId: c.profileId, name: "Finance", query: "q=finance&country=LR", lastRunAt: new Date(Date.now() - 2 * 86_400_000) } });
    await liveJob(e);
    expect([await tasks.alerts(), await tasks.alerts()]).toEqual([1, 0]);
  });
  it("rate limits under concurrency", async () => {
    const r = await settled(Array.from({ length: 10 }, () => rateLimit("k", 4, 60)));
    expect(r.ok).toBe(4);
  });
  it("deletes accounts completely and keeps organisations owned", async () => {
    const e = await employer(), c = await candidate(), j = await liveJob(e), data = await pdf(SAMPLE_CV);
    const d = await cand.uploadDocument({ userId: c.user.id, profileId: c.profileId, kind: "CV", data, type: sniff(data)!, filename: "cv.pdf" });
    await applyTo(c, j.id, { documentId: d.id });
    await cand.deleteAccount(c.user.id);
    expect([await db.user.count({ where: { id: c.user.id } }), await db.document.count(), await db.application.count()]).toEqual([0, 0, 0]);
    const { storage } = await import("@/server/storage");
    await expect(storage().get(d.storageKey)).rejects.toThrow();
    await cand.deleteAccount(e.user.id);
    expect(await db.organization.count()).toBe(0);
  });
  it("audits administrator actions and ends sessions on suspension", async () => {
    const a = await user("Admin"), e = await employer("Org", { verified: false });
    await db.session.create({ data: { id: "s", token: "t", userId: e.user.id, expiresAt: new Date(Date.now() + 1e9) } });
    await admin.setUserStatus(a, e.user.id, true, "fraud");
    expect(await db.session.count()).toBe(0);
    await expect(admin.decideVerification(a, e.org.id, false, "")).rejects.toThrow(/reason/);
    await admin.decideVerification(a, e.org.id, true, "");
    expect((await db.auditLog.findMany()).map((l) => l.action)).toEqual(expect.arrayContaining(["user.suspended", "org.verified"]));
  });
});
