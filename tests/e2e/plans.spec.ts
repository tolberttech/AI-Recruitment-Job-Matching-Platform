import { expect, test } from "@playwright/test";
import { ADMIN } from "../../playwright.config";
import { login, register, session } from "./helpers";

test("mobile money payment activates a plan only after staff confirm it, and limits follow the plan", async ({ browser }) => {
  const e = await session(browser, (p) => register(p, "Paul Payer", "paul@e2e.test", "I am hiring", "Small Shop"));
  await e.goto("/employer/billing");
  const starter = e.locator("section", { has: e.getByRole("heading", { name: "Starter" }) });
  await starter.getByLabel("Pay with").selectOption("mobile_money");
  await starter.getByRole("button", { name: /Starter/ }).click();
  await e.waitForURL("**/billing/manual**");
  await e.getByLabel("Transaction ID").fill("MM-12345-E2E");
  await e.getByRole("button", { name: "I have paid" }).click();
  await e.goto("/employer/billing");
  await expect(e.getByText("Being confirmed")).toBeVisible();
  const a = await session(browser, (p) => login(p, ADMIN.email, ADMIN.password));
  await a.goto("/admin/billing");
  a.once("dialog", (d) => d.accept());
  await a.getByRole("listitem").filter({ hasText: "MM-12345-E2E" }).getByRole("button", { name: "Money received" }).click();
  await expect(a.getByText("MM-12345-E2E")).toHaveCount(0);
  await e.goto("/employer/billing");
  await expect(e.getByRole("heading", { name: "Starter" }).first()).toBeVisible();
  await expect(e.getByText("0 of 3", { exact: true })).toBeVisible();
  await e.goto("/employer/candidates");
  await expect(e.getByText("Candidate search is part of the Professional plan")).toBeVisible();
  await e.goto("/employer/team");
  await e.getByLabel("Work email").fill("one@e2e.test"); await e.getByRole("button", { name: "Invite" }).click();
  await expect(e.getByText("Send this link to your colleague")).toBeVisible();
  await e.getByLabel("Work email").fill("two@e2e.test"); await e.getByRole("button", { name: "Invite" }).click();
  await expect(e.getByRole("alert").filter({ hasText: /plan/i })).toBeVisible();
  await a.context().close(); await e.context().close();
});

test("agency adds a client and posts for them", async ({ browser }) => {
  const p = await session(browser, (x) => register(x, "Ada Agent", "ada@e2e.test", "I run a recruitment agency", "Coastline Recruiters"));
  await p.goto("/employer/clients");
  await p.getByLabel("Client name").fill("Secret Mining Co");
  await p.getByRole("button", { name: "Add client" }).click();
  await expect(p.getByRole("heading", { name: "Secret Mining Co" })).toBeVisible();
  await p.goto("/employer/jobs/new");
  await expect(p.getByLabel("Client")).toContainText("Secret Mining Co");
  await p.goto("/employer/placements");
  await expect(p.getByText("No placements yet")).toBeVisible();
  await p.context().close();
});
