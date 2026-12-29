/**
The employee can return from their journal to the personal history. Earlier sending records
remain available in the common journal. The reviewer sees only the history of their own answers.
*/
import { expect, type Locator, type Page, test } from "@playwright/test";

import { DESKTOP, horizontalOverflow, LARGE_PHONE_TEXT, PHONE } from "./geometry.fixtures.ts";
import { openAllTopics, openRating, ready, signInAs, withRatingRefresh } from "./steps.fixtures.ts";

const ADMIN = "Нина Полевая";
const LEAD = "Виктор Озеров";
const EMPLOYEE = "Ольга Ключева";
const CHECKED = "Игорь Лугов";
const TAP = 44;
const SENDING = /^\d{1,2} [а-я]+, \d{2}:\d{2} · \d+ навык(?:а|ов)?$/u;

function pastSends(page: Page): Locator {
  return page.locator(".past-sends");
}

async function checkTap(page: Page, name: string): Promise<void> {
  const heights = await page
    .locator(".past-sends summary:visible, #sheet-history summary:visible")
    .evaluateAll((lines) => lines.map((line) => line.getBoundingClientRect().height));
  expect(
    heights.filter((height) => height < TAP),
    name,
  ).toEqual([]);
}

async function capture(page: Page, name: string): Promise<void> {
  for (const { name: size, width, text } of [DESKTOP, PHONE, LARGE_PHONE_TEXT]) {
    await page.setViewportSize({ width, height: 900 });
    await page.addStyleTag({ content: `html { font-size: ${String(text)}% }` });
    expect(await horizontalOverflow(page), `${name} at ${size}`).toBe(0);
    if (width !== DESKTOP.width) await checkTap(page, `${name} at ${size}`);
    await page.screenshot({ path: `.artifacts/journal/${name}-${size}.png` });
  }
  await page.setViewportSize({ width: DESKTOP.width, height: 900 });
  await page.addStyleTag({ content: "html { font-size: 100% }" });
}

test("a journal link opens the employee's own latest changes on the sheet", async ({ page }) => {
  await signInAs(page, EMPLOYEE);
  await page.goto("/my/rating");
  await openAllTopics(page);
  const first = page.locator(".sk1.done").first();
  const change = first.locator('[role="radio"][aria-checked="false"]').first();
  await withRatingRefresh(page, () => change.click());
  const versions = page.locator("#sheet-history .rev-item");
  await expect(versions.nth(1)).toBeAttached();
  const count = await versions.count();
  await page.goto("/my/journal");
  const steps = page.locator(".ad-log li");
  await expect(steps.filter({ hasText: "вход" }).first()).toBeVisible();
  await capture(page, "journal-employee");
  await page.getByRole("link", { name: "История самооценки" }).click();
  await expect(page).toHaveURL(/\/my\/rating#sheet-history$/u);
  await expect(page.locator("#sheet-history")).toHaveAttribute("open", "");
  await expect(versions).toHaveCount(count);
  const summary = versions.first().locator("summary");
  await expect(summary).toContainText(EMPLOYEE);
  await expect(summary).toContainText("текущая версия");
  await summary.click();
  await expect(versions.first().locator(".rev-delta").first()).toBeVisible();
  await capture(page, "sheet-revisions");
});

test("the administrator can still filter old self-rating submissions by action", async ({
  page,
}) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/journal");
  const lines = page.locator(".ad-log li");
  await expect(lines.first()).toBeVisible();
  await capture(page, "journal-admin");
  await page.getByLabel("Действие").selectOption("Самооценка отправлена");
  await expect(page).toHaveURL(/action=/u);
  await expect(lines.first()).toContainText(/Самооценка отправлена: Ольга Ключева, \d+ навык/u);
  await expect(lines.filter({ hasNotText: "Самооценка отправлена" })).toHaveCount(0);
  await capture(page, "journal-admin-chosen");
});

test("the tech lead sees the own sends and hears nothing of the self-rating", async ({ page }) => {
  await signInAs(page, LEAD);
  await openRating(page, CHECKED);
  await pastSends(page).locator("summary").click();
  await expect(pastSends(page).locator("li").first()).toHaveText(SENDING);
  await capture(page, "sheet-lead");

  await page.goto("/my/journal");
  const steps = page.locator(".ad-log li");
  await expect(steps.filter({ hasText: `отправлена оценка: ${CHECKED}` }).first()).toBeVisible();
  await expect(steps.filter({ hasText: "Самооценка" }).filter({ hasText: EMPLOYEE })).toHaveCount(
    0,
  );
  await capture(page, "journal-lead");
});

/**
Saves the open card with other words of address; the save leads back to the list.
*/
async function changeAddress(page: Page, value: "female" | "male"): Promise<void> {
  await page.getByLabel("Обращение").selectOption(value);
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/people$/u);
}

test("the card and journal keep the selected person readable with large text", async ({ page }) => {
  const name = "Денис Полянский";
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs(page, ADMIN);
  await page.goto("/admin/people");
  await ready(page);
  await page.addStyleTag({ content: "html { font-size: 160% }" });
  await page.getByRole("button", { name: `Действия: ${name}` }).click();
  await page.getByRole("link", { name: /^Изменить/u }).click();
  await expect(page.getByLabel("Обращение")).toHaveValue("male");
  await expect(page.getByLabel("Обращение").locator("option")).toHaveText(["он", "она"]);
  expect(await horizontalOverflow(page)).toBe(0);
  const products = page.locator(".pf-products label");
  await expect(products.first()).toBeVisible();
  expect(
    await products.evaluateAll((labels) =>
      labels.every((label) => {
        const { display, flexDirection } = getComputedStyle(label);
        return display === "flex" && flexDirection === "row";
      }),
    ),
  ).toBe(true);
  const fields = page.locator(".pf-grid .ad-input");
  await expect(fields).toHaveCount(2);
  expect(
    await fields.evaluateAll((all) =>
      all.every((element) => element.scrollWidth <= element.clientWidth),
    ),
  ).toBe(true);
  await changeAddress(page, "female");
  await page.goto("/admin/journal");
  await ready(page);
  await page.addStyleTag({ content: "html { font-size: 160% }" });
  await page.getByLabel("Человек", { exact: true }).selectOption({ label: name });
  const caption = page.locator(".jn-filters .pf-choice:has(select[aria-label=Человек]) > span");
  await expect(caption).toHaveText(name);
  expect(await caption.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
    true,
  );
  const newest = page.locator(".ad-log li").first();
  await expect(newest).toContainText(name);
  await expect(newest).toContainText("обращение «он» → «она»");
  expect(await horizontalOverflow(page)).toBe(0);
  // The other checks share the database.
  await page.goto("/admin/person/denis-polyansky");
  await ready(page);
  await changeAddress(page, "male");
});
