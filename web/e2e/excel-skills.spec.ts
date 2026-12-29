import { expect, test } from "@playwright/test";

import { DESKTOP, LARGE_PHONE_TEXT, PHONE } from "./geometry.fixtures.ts";
import { openAllTopics, signInAs } from "./steps.fixtures.ts";

const NAMES = ["Find a book on the shelf", "Borrow a book at the desk", "Return a book on time"];

test("the sheet keeps Excel names and fits the viewport", async ({ page }) => {
  await signInAs(page, "Денис Полянский");
  await page.goto("/my/rating");
  await expect(page.locator("[data-topic]").first()).toHaveAttribute("data-topic", "Library");
  // One canvas of topics: nothing stands above them and nothing is folded at first.
  await expect(page.getByRole("button", { name: /^Развернуть: /u })).toHaveCount(0);
  await openAllTopics(page);
  const rows = page.locator(".sk1");
  const products = page.locator("[data-topic]").last();
  await expect(products).toHaveAttribute("data-topic", "Продукты");
  await expect(products.locator(".sk1 .nm")).toContainText(["Book desk", "Book search"]);
  for (const name of NAMES) await expect(rows.getByText(name, { exact: true })).toHaveCount(1);
  for (const { width, text, name } of [DESKTOP, PHONE, LARGE_PHONE_TEXT]) {
    await page.setViewportSize({ width, height: 900 });
    await page.addStyleTag({ content: `html { font-size: ${String(text)}% }` });
    const nest = rows.filter({ hasText: "Borrow a book at the desk" }).first();
    await nest.evaluate((element) => {
      element.scrollIntoView({ block: "center" });
    });
    await expect(nest).toBeInViewport();
    await page.screenshot({ path: `.artifacts/excel-skills/${name}.png` });
    expect(
      await page.locator("html").evaluate((element) => element.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});
