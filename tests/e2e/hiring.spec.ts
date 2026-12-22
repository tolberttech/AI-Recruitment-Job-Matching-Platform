import { expect, test, type Page } from "@playwright/test";
import { ADMIN } from "../../playwright.config";
import { SAMPLE_CV } from "../fixtures";
import { cvPdf, login, noOverflow, register, session } from "./helpers";

// One hire from start to finish, through three signed-in people.
test.describe.configure({ mode: "serial" });
let employer: Page, seeker: Page, admin: Page, jobUrl = "", appUrl = "";
test.afterAll(async () => { for (const p of [employer, seeker, admin]) await p?.context().close(); });

test("employer registers and posts a job from an edited draft", async ({ browser }) => {
  employer = await session(browser, (p) => register(p, "Esther Employer", "esther@e2e.test", "I am hiring", "Harbour Aid Liberia"));
  await employer.goto("/employer/jobs/new");
  await employer.getByLabel("Job title").fill("Finance Officer");
  await employer.getByLabel("City").fill("Monrovia");
  await employer.getByLabel("Category").selectOption("Accounting and Finance");
  await employer.getByLabel("Required skills").fill("QuickBooks, Payroll, Financial Reporting");
  await employer.getByLabel("Responsibilities", { exact: true }).fill("Prepare monthly donor reports\nProcess payroll");
  await employer.getByRole("button", { name: "Write a draft" }).click();
  const draft = employer.getByRole("region", { name: "Suggested draft" });
  await expect(draft).toContainText("We are recruiting a Finance Officer");
  await expect(employer.getByLabel("Description", { exact: true })).toHaveValue(""); // nothing is used until approved
  await draft.getByRole("button", { name: "Use this draft" }).click();
  await expect(employer.getByLabel("Description", { exact: true })).toHaveValue(/We are recruiting a Finance Officer/);
  await employer.getByLabel("Description", { exact: true }).fill("Harbour Aid needs a finance officer to run payroll, donor reporting and bank reconciliation for three field projects in Liberia.");
  await employer.getByRole("button", { name: "Publish job" }).click();
  await employer.waitForURL(/\/employer\/jobs\/(?!new)/);
  jobUrl = employer.url();
  await expect(employer.getByText("A moderator is checking this job")).toBeVisible();
});

test("the job is hidden until an administrator approves it", async ({ browser, page }) => {
  await page.goto("/jobs?q=finance");
  await expect(page.getByRole("link", { name: "Finance Officer" })).toHaveCount(0);
  admin = await session(browser, (p) => login(p, ADMIN.email, ADMIN.password));
  await admin.goto("/admin/jobs");
  await admin.getByRole("button", { name: "Approve" }).click();
  await expect(admin.getByText("The review queue is empty")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: "Finance Officer" })).toBeVisible();
  await admin.goto("/admin/audit");
  await expect(admin.getByRole("cell", { name: "job.approved" })).toBeVisible();
});

test("job seeker uploads a CV, corrects it and publishes a profile", async ({ browser }) => {
  seeker = await session(browser, (p) => register(p, "Mariama Sample", "mariama@e2e.test", "I am looking for work"));
  await seeker.goto("/candidate/cv");
  await seeker.getByLabel("File").first().setInputFiles({ name: "mariama-cv.pdf", mimeType: "application/pdf", buffer: await cvPdf(SAMPLE_CV.replaceAll("•", "-")) });
  await seeker.getByRole("button", { name: "Upload and read CV" }).click();
  await seeker.waitForURL(/\/candidate\/cv\/.+/);
  await expect(seeker.getByText("Nothing has been saved yet")).toBeVisible();
  await expect(seeker.getByLabel("Employer").first()).toHaveValue("Hope Relief Foundation");
  await expect(seeker.getByRole("button", { name: "Remove QuickBooks" })).toBeVisible();
  await seeker.getByLabel("Headline").fill("Finance officer in the NGO sector");
  await seeker.getByRole("button", { name: "Save to my profile" }).click();
  await seeker.waitForURL(/\/candidate\/profile/);
  await seeker.goto("/candidate/profile");
  await expect(seeker.getByLabel("Headline")).toHaveValue("Finance officer in the NGO sector");
  await seeker.getByLabel("Publish my profile").check();
  await seeker.getByRole("button", { name: "Save visibility" }).click();
  await expect(seeker.getByText("Published", { exact: true })).toBeVisible();
});

test("job seeker finds the job, sees why it matches and applies once", async () => {
  await seeker.goto("/candidate/matches");
  await expect(seeker.getByRole("link", { name: "Finance Officer" })).toBeVisible();
  await expect(seeker.getByText(/% · (Strong|Good) match/)).toBeVisible();
  await seeker.goto("/jobs?q=payroll");
  await seeker.getByRole("link", { name: "Finance Officer" }).click();
  await expect(seeker.getByText(/Never pay to apply/).first()).toBeVisible();
  await seeker.getByRole("link", { name: /^Apply/ }).or(seeker.getByRole("button", { name: /^Apply/ })).first().click();
  await seeker.getByLabel("Cover letter").fill("I have managed donor budgets for five years and would like to do the same for Harbour Aid.");
  await seeker.getByRole("button", { name: "Send application" }).click();
  await seeker.waitForURL(/\/candidate\/applications\/.+/);
  await expect(seeker.getByRole("heading", { level: 1 })).toHaveText("Finance Officer");
});

test("employer reviews evidence without seeing hidden contact details", async () => {
  await employer.goto("/employer/applications");
  await employer.getByRole("link", { name: "Mariama Sample" }).click();
  await employer.waitForURL(/\/employer\/applications\/.+/);
  appUrl = employer.url();
  await expect(employer.getByText("Not shared, use messages")).toBeVisible();
  await expect(employer.locator("body")).not.toContainText("mariama@e2e.test");
  await employer.getByRole("button", { name: "Summarise" }).click();
  await expect(employer.getByRole("heading", { name: "Requirements and evidence" })).toBeVisible();
  await expect(employer.getByLabel("Stage", { exact: true })).toHaveValue(/.+/);
  await expect(employer.getByLabel("Stage", { exact: true }).locator("option:checked")).toContainText("Applied"); // the score moved nothing
  await employer.getByLabel("New note").fill("Strong donor reporting background.");
  await employer.getByRole("button", { name: "Add note" }).click();
  await expect(employer.getByText("Strong donor reporting background.")).toBeVisible();
  await employer.getByLabel("Stage", { exact: true }).selectOption({ label: "Shortlisted" });
  await employer.getByRole("button", { name: "Update stage" }).click();
  await expect(employer.getByText("Stage updated.")).toBeVisible();
  const cv = await employer.request.get((await employer.getByRole("link", { name: "Open CV" }).getAttribute("href"))!);
  expect(cv.status()).toBe(200);
});

test("candidate sees the status but never the private note", async () => {
  await seeker.reload();
  await expect(seeker.getByText("Shortlisted").first()).toBeVisible();
  await expect(seeker.locator("body")).not.toContainText("Strong donor reporting background.");
});

test("interview is scheduled, confirmed and scored", async () => {
  await employer.goto(appUrl);
  await employer.getByText("Choose a time").click();
  const at = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 11) + "10:00";
  await employer.getByLabel("Date and time").fill(at);
  await employer.getByRole("button", { name: "Suggest criteria and questions" }).click();
  await employer.getByRole("button", { name: "Use these criteria" }).click();
  await employer.getByRole("button", { name: "Send invitation" }).click();
  await employer.waitForURL(/\/employer\/interviews\/.+/);
  await expect(employer.getByText("You can fill this in once the interview has started.")).toBeVisible();
  await seeker.reload();
  await expect(seeker.getByRole("link", { name: "Join online" })).toBeVisible();
  const ics = await seeker.request.get((await seeker.getByRole("link", { name: "Download calendar file" }).getAttribute("href"))!);
  expect(await ics.text()).toContain("BEGIN:VEVENT");
  await seeker.getByRole("button", { name: "Confirm" }).click();
  await expect(seeker.getByText("Confirmed", { exact: true })).toBeVisible();
  await employer.reload();
  await expect(employer.getByText("Confirmed", { exact: true })).toBeVisible();
  await employer.getByRole("button", { name: "Mark as done" }).click();
  await expect(employer.getByLabel("Evidence")).toBeVisible();
  for (const g of await employer.locator("fieldset:has(input[type=radio])").all()) await g.locator("label").nth(3).click();
  await employer.getByLabel("Your recommendation").selectOption("Advance");
  await employer.getByLabel("Evidence").fill("Explained a full payroll cycle and showed a sample donor report.");
  await employer.getByRole("button", { name: "Save scorecard" }).click();
  await expect(employer.getByRole("button", { name: "Update scorecard" })).toBeVisible();
});

test("messages reach the other side", async () => {
  await employer.goto(appUrl);
  await employer.getByPlaceholder("Write a message").fill("Could you share your notice period?");
  await employer.getByRole("button", { name: "Send message" }).click();
  await expect(employer.getByText("Could you share your notice period?")).toBeVisible();
  await seeker.reload();
  await expect(seeker.getByText("Could you share your notice period?")).toBeVisible();
});

test("analytics counts the real activity", async () => {
  await employer.goto("/employer/analytics");
  await expect(employer.getByText("Reached interview").locator("..")).toContainText("1");
});

test("other accounts are kept out", async ({ browser, page }) => {
  const rival = await session(browser, (p) => register(p, "Rival Recruiter", "rival@e2e.test", "I am hiring", "Rival Ltd"));
  for (const u of [appUrl, jobUrl]) { const r = await rival.goto(u); await expect(rival.getByText("Mariama Sample")).toHaveCount(0); await expect(rival.getByRole("heading", { level: 1 })).toHaveText(/not find|not found/i); expect([200, 404]).toContain(r!.status()); }
  const doc = await employer.goto(appUrl).then(() => employer.getByRole("link", { name: "Open CV" }).getAttribute("href"));
  expect((await rival.request.get(doc!)).status()).toBe(404);
  await rival.goto("/admin/users"); await rival.waitForURL("**/employer");
  await seeker.goto("/employer/applications"); await seeker.waitForURL("**/candidate");
  await page.goto("/admin"); await page.waitForURL("**/login**");
  await rival.context().close();
});

test("every workspace page fits a phone", async () => {
  test.setTimeout(120_000);
  const routes: [Page, string[]][] = [
    [seeker, ["", "/matches", "/applications", "/saved", "/profile", "/cv", "/assistant", "/billing"].map((x) => `/candidate${x}`)],
    [employer, [...["", "/jobs", "/jobs/new", "/applications", "/applications?view=board", "/candidates", "/interviews", "/analytics", "/company", "/team", "/pipeline", "/billing"].map((x) => `/employer${x}`), appUrl, jobUrl]],
    [admin, ["", "/organizations", "/jobs?status=PUBLISHED", "/reports", "/users", "/billing", "/plans", "/ai", "/support", "/audit", "/settings"].map((x) => `/admin${x}`)],
  ];
  await Promise.all(routes.map(async ([p, urls]) => { await p.setViewportSize({ width: 375, height: 760 }); for (const u of urls) { await p.goto(u); await expect(p.getByRole("heading", { level: 1 })).toBeVisible(); await noOverflow(p); } }));
});

test("withdrawing removes the employer's access", async () => {
  const doc = await employer.goto(appUrl).then(() => employer.getByRole("link", { name: "Open CV" }).getAttribute("href"));
  await seeker.goto("/candidate/applications");
  await seeker.getByRole("link", { name: "Finance Officer" }).click();
  seeker.once("dialog", (d) => d.accept());
  await seeker.getByRole("button", { name: "Withdraw application" }).click();
  await expect(seeker.getByText("You withdrew this application")).toBeVisible();
  await employer.reload();
  await expect(employer.getByText(/withdrew this application/)).toBeVisible();
  expect((await employer.request.get(doc!)).status()).toBe(404);
});
