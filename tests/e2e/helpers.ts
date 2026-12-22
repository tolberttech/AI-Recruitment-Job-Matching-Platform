import { expect, type Browser, type Page } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";

export const PASSWORD = "Correct-horse-9";
export async function register(page: Page, name: string, email: string, kind: "I am looking for work" | "I am hiring" | "I run a recruitment agency", org = "") {
  await page.goto("/register");
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/onboarding");
  await page.getByText(kind).click();
  if (org) await page.getByLabel(/Organisation name|Agency name/).fill(org);
  await page.getByLabel("Country").selectOption("LR");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/\/(candidate\/cv|employer)/);
}
export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/(candidate|employer|admin)/);
}
export async function session(browser: Browser, fn: (p: Page) => Promise<void>) { const c = await browser.newContext(); const p = await c.newPage(); await fn(p); return p; }
export async function cvPdf(text: string) {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  let page = doc.addPage(), y = 800;
  for (const l of text.split("\n")) { if (y < 40) { page = doc.addPage(); y = 800; } page.drawText(l, { x: 40, y, size: 10, font }); y -= 14; }
  return Buffer.from(await doc.save());
}
export async function noOverflow(page: Page) {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect.soft(wide, `${page.url()} scrolls sideways by ${wide}px`).toBeLessThanOrEqual(0);
}
