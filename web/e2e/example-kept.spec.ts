/**
An example from work is on its way until the server has it: the bar says so from the first letter,
and no way of leaving the sheet loses it.
*/
import { expect, type Locator, type Page, test } from "@playwright/test";

import { openAllTopics, ready, signInAs } from "./steps.fixtures.ts";

const FILLING = "Денис Полянский";
const SAVE = "**/api/trpc/save*";
const CLOCK_AHEAD_MS = 1000;

async function sheetReady(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/my\/rating$/u);
  await ready(page);
  await openAllTopics(page);
}

async function openSheet(page: Page): Promise<void> {
  await page.goto("/my/rating");
  await sheetReady(page);
}

/**
The explanation of the first open skill. The words differ on every run: the sheet keeps an example
through the clearing of its marks, and an old one would pass for the new.
*/
async function openField(page: Page): Promise<Locator> {
  const row = page.locator(".sk1").filter({ has: page.getByRole("radio", { disabled: false }) });
  await row.first().locator(".nr").click();
  return page.locator(".skill-details").getByRole("textbox", { name: "Пример из работы" });
}

function freshWords(): string {
  return `Разобрал задачу ${String(Date.now())}`;
}

function bar(page: Page): Locator {
  return page.locator(".sfoot .save");
}

/**
Holds the saving until it is let go, as a slow server does.
*/
async function holdSaving(page: Page): Promise<() => void> {
  const gate = Promise.withResolvers<undefined>();
  await page.route(SAVE, async (route) => {
    await gate.promise;
    await route.continue();
  });
  return () => {
    gate.resolve(undefined);
  };
}

/**
Stops the clock of the page: the pause in typing never ends by itself, so only the way of leaving sends the example.
*/
async function stopClock(page: Page): Promise<void> {
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + CLOCK_AHEAD_MS);
}

async function expectStored(page: Page, words: string): Promise<void> {
  await page.clock.resume();
  await openSheet(page);
  const field = await openField(page);
  await expect(field).toHaveValue(words);
}

test.beforeEach(async ({ page }) => {
  await signInAs(page, FILLING);
  await openSheet(page);
});

test("the bar calls the example saved only after the server has it", async ({ page }) => {
  const letGo = await holdSaving(page);
  const words = freshWords();
  const field = await openField(page);
  await stopClock(page);
  await field.fill(words);
  await expect(bar(page)).toHaveText("Сохраняем…");
  const asked = page.waitForRequest(SAVE);
  await page.keyboard.press("Escape");
  await asked;
  await expect(bar(page)).toHaveText("Сохраняем…");
  letGo();
  await expect(bar(page)).toHaveText("Сохранено");
  await expectStored(page, words);
});

test("a reload right after the example asks first and loses nothing", async ({ page }) => {
  const words = freshWords();
  const field = await openField(page);
  await stopClock(page);
  await field.fill(words);
  const asked = page.waitForEvent("dialog");
  const reloading = page.locator("body").evaluate((body) => {
    body.ownerDocument.defaultView?.location.reload();
  });
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
  await reloading;
  await expect(bar(page)).toHaveText("Сохраняем…");
  await page.clock.resume();
  await expect(bar(page)).toHaveText("Сохранено");
  await expectStored(page, words);
});

test("another screen opened right after the example loses nothing", async ({ page }) => {
  // The way back stays inside the application only when the sheet was opened from there.
  await page.goto("/my/card");
  await ready(page);
  await page.getByRole("link", { name: "Оценить навыки", exact: true }).first().click();
  await sheetReady(page);
  const words = freshWords();
  const field = await openField(page);
  await stopClock(page);
  await field.fill(words);
  const stored = page.waitForResponse(SAVE);
  await page.goBack();
  await expect(page).toHaveURL(/\/my\/card$/u);
  const response = await stored;
  expect(response.ok()).toBe(true);
  await expectStored(page, words);
});

test("an example reaches history only when the server has saved it", async ({ page }) => {
  const letGo = await holdSaving(page);
  const words = freshWords();
  const field = await openField(page);
  const request = page.waitForRequest(SAVE);
  await field.fill(words);
  await page.keyboard.press("Escape");
  await request;
  await page.locator(".sfoot").getByRole("link", { name: "История" }).click();
  const history = page.locator("#sheet-history");
  await expect(history).toHaveAttribute("open", "");
  await expect(history.getByRole("button", { name: "Сравнить", disabled: false })).toHaveCount(0);
  await expect(history).not.toContainText(words);
  letGo();
  await expect(bar(page)).toHaveText("Сохранено");
  const latest = history.locator(".rev-item").first();
  await expect(latest).toContainText(words);
  await latest.locator("summary").click();
  await expect(latest.locator(".rev-note").first()).toContainText(words);
  await openSheet(page);
  await expect(await openField(page)).toHaveValue(words);
});
