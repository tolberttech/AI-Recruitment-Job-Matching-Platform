import { expect, test } from "@playwright/test";
import { noOverflow } from "./helpers";

const PAGES = ["/", "/jobs", "/pricing", "/safety", "/privacy", "/terms", "/login", "/register", "/forgot-password"];
test("public pages work on a phone in light and dark, without script errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${page.url()} ${m.text()}`); });
  await page.setViewportSize({ width: 360, height: 740 });
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    for (const u of PAGES) { await page.goto(u); await expect(page.getByRole("heading", { level: 1 })).toBeVisible(); await noOverflow(page); }
  }
  expect(errors).toEqual([]);
});
test("a wrong password is refused with a clear message", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email address").fill("nobody@e2e.test");
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /invalid/i })).toBeVisible();
});
test("scheduled jobs and the API refuse callers without a key", async ({ request }) => {
  expect((await request.get("/api/cron/all")).status()).toBe(401);
  expect((await request.get("/api/cron/all", { headers: { Authorization: "Bearer e2e-cron" } })).status()).toBe(200);
  expect((await request.get("/api/v1/applications")).status()).toBe(401);
  const h = (await request.get("/")).headers();
  expect(h["content-security-policy"]).toBeTruthy(); expect(h["x-frame-options"] ?? h["content-security-policy"]).toMatch(/DENY|frame-ancestors/);
});
