import { expect, type Locator, type Page, test } from "@playwright/test";

import { ready, signInAs } from "./steps.fixtures.ts";

const TOTAL = 1000;

async function sum(page: Page): Promise<number> {
  const heads = await page.locator(".rl-tpnum").allTextContents();
  return heads.reduce((all, head) => all + Number(/(\d+) балл/u.exec(head)?.[1] ?? 0), 0);
}

test("the administrator changes the points of a skill and the role still holds 1000", async ({
  page,
}) => {
  await signInAs(page, "Нина Полевая");
  await page.goto("/admin/roles");
  await page.getByRole("link", { name: "Каталогизатор" }).click();
  await ready(page);
  await expect.poll(() => sum(page)).toBe(TOTAL);
  const topic = page.locator(".rl-tphead", { hasText: "Library" });
  const before = await topic.locator(".rl-tpnum").textContent();
  await topic.click();
  const points = page.getByRole("textbox", { name: "Баллы: Find a book on the shelf" });
  await expect(points).toHaveValue("200");
  await points.fill("100");
  await points.press("Enter");
  await expect(topic.locator(".rl-tpnum")).toHaveText(before ?? "");
  await expect(points).toHaveValue("100");
  expect(await sum(page)).toBe(TOTAL);
  // A wrong number is not taken: the old points come back.
  await points.fill("1000");
  await points.press("Enter");
  await expect(points).toHaveValue("100");
  await page.reload();
  await topic.click();
  await expect(points).toHaveValue("100");
  const restored = page.waitForResponse(/setPoints/u);
  await points.fill("200");
  await points.press("Enter");
  const reply = await restored;
  expect(reply.ok()).toBe(true);
  await expect(topic.locator(".rl-tpnum")).toHaveText(before ?? "");
});

test("a refused save brings the old points back and says why on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await signInAs(page, "Нина Полевая");
  await page.goto("/admin/roles");
  await page.getByRole("link", { name: "Каталогизатор" }).click();
  await ready(page);
  await page.locator(".rl-tphead", { hasText: "Library" }).click();
  const points = page.getByRole("textbox", { name: "Баллы: Find a book on the shelf" });
  await expect(points).toHaveValue("200");
  await page.route(/setPoints/u, (route) => route.abort());
  await points.fill("100");
  await points.press("Enter");
  await expect(points).toHaveValue("200");
  await expect(page.getByText("Нет связи с сервером")).toBeInViewport();
});

/**
Opens a topic by its fold, types into the first skill, folds and unfolds: the words are still there.
*/
async function expectTypedKept(page: Page, fold: Locator): Promise<void> {
  const typed = "Набранное и не сохранённое";
  await fold.click();
  await page
    .getByRole("button", { name: /^Изменить навык/u })
    .first()
    .click();
  const about = page.getByLabel("Пояснение");
  await about.fill(typed);
  await fold.click();
  await expect(about).toBeHidden();
  await fold.click();
  await expect(about).toHaveValue(typed);
}

test("folding the skills of a topic keeps what is typed", async ({ page }) => {
  await signInAs(page, "Нина Полевая");
  await page.goto("/admin/roles");
  await ready(page);
  const fold = page.getByRole("button", { name: /^Навыки темы/u }).first();
  await expectTypedKept(page, fold);
});

test("folding a topic of a role keeps what is typed", async ({ page }) => {
  await signInAs(page, "Нина Полевая");
  await page.goto("/admin/roles");
  await page.getByRole("link", { name: "Каталогизатор" }).click();
  await ready(page);
  const topic = page.locator(".rl-tphead", { hasText: "Library" });
  await expectTypedKept(page, topic);
});

test("the button above the role leads back to all roles", async ({ page }) => {
  await signInAs(page, "Нина Полевая");
  await page.goto("/admin/roles");
  await page.getByRole("link", { name: "Библиотекарь" }).click();
  await page.getByRole("link", { name: "← Все роли" }).click();
  await expect(page).toHaveURL(/\/admin\/roles$/u);
});
