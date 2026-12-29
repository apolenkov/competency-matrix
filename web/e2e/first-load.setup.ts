import { expect, test } from "@playwright/test";

import { ready, signInAs } from "./steps.fixtures.ts";

const STALL_MS = 5000;

// Start with a fresh training database. Include the sign-in itself and the first real click.
test("the team responds to a click after sign-in", async ({ page }) => {
  const start = performance.now();
  await signInAs(page, "Виктор Озеров");
  const person = "Мария Снегова";
  const row = page.locator(".li", { hasText: person });
  await expect(row).toBeVisible();
  const visible = performance.now();
  await row.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(person);
  await expect(page.locator("section.shead")).toBeVisible();
  await ready(page);
  const elapsed = performance.now() - start;
  console.log("team ready ms", Math.round(visible - start), "open ms", Math.round(elapsed));
  expect(elapsed).toBeLessThan(STALL_MS);
});
