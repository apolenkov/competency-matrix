/**
A lost sign-in or connection: the page stays as it is, with everything written on it.
*/
import { expect, type Page, type Request, test } from "@playwright/test";

import { block, fillNew, openOwn, remove, row, save } from "./own-skills.fixtures.ts";
import { fillHead, openAllTopics, ready, signInAs } from "./steps.fixtures.ts";

const FILLING = "Денис Полянский";
const NO_CONNECTION = /^Нет связи с сервером/u;

/**
The addresses a press has asked for, up to the words of the failure: a fresh page would be one of them.
*/
async function askedBy(page: Page, press: () => Promise<void>): Promise<string[]> {
  const asked: string[] = [];
  const note = (request: Request): void => {
    asked.push(new URL(request.url()).pathname);
  };
  page.on("request", note);
  await press();
  page.off("request", note);
  return asked;
}

async function expectKept(page: Page, words: RegExp): Promise<void> {
  const asked = await askedBy(page, async () => {
    await save(page);
    await expect(block(page).getByRole("alert")).toHaveText(words);
    await expect(block(page).locator("fieldset")).toBeEnabled();
  });
  expect(asked).toEqual(["/api/trpc/addOwnSkill"]);
  await expect(block(page).getByLabel("Название")).toHaveValue("Роспись по ткани");
}

test("a lost sign-in or connection keeps the skill being written", async ({ page }) => {
  await signInAs(page, FILLING);
  await openOwn(page);
  await fillNew(page, "Роспись по ткани", "2");
  const context = page.context();

  await context.setOffline(true);
  await expectKept(page, NO_CONNECTION);
  await context.setOffline(false);

  const cookies = await context.cookies();
  await context.clearCookies();
  await expectKept(page, /вход|войдите/iu);
  await context.addCookies(cookies);

  await save(page);
  await expect(row(page, "Роспись по ткани")).toBeVisible();
  await remove(page, "Роспись по ткани");
});

async function sendOffline(page: Page): Promise<string[]> {
  await page.context().setOffline(true);
  const asked = await askedBy(page, async () => {
    await page.locator(".sfoot").getByRole("button", { name: "Отправить", exact: true }).click();
    const zero = page.locator(".sfoot .cfm").getByRole("button", { name: "Отправить" });
    const problem = page.getByRole("alert").filter({ hasText: NO_CONNECTION });
    await expect(zero.or(problem)).toBeVisible();
    if (await zero.isVisible()) await zero.click();
    await expect(problem).toBeVisible();
  });
  await page.context().setOffline(false);
  return asked;
}

test("a personal save without a connection keeps the skill being written", async ({ page }) => {
  await signInAs(page, FILLING);
  await openOwn(page);
  await fillNew(page, "Роспись по ткани", "2");
  await openAllTopics(page);
  const mark = page.locator('.sk1.done [role="radio"][aria-checked="false"]').first();
  await page.context().setOffline(true);
  const asked = await askedBy(page, async () => {
    await mark.click();
    await expect(page.locator(".sfoot .save")).toHaveText("Не сохранилось, проверьте связь");
  });
  expect(asked).toContain("/api/trpc/saveOwn");
  expect(asked).not.toContain("/api/trpc/send");
  await page.context().setOffline(false);
  await expect(page.locator(".sfoot .save")).toHaveText("Сохранено");
  await expect(page.locator(".shead")).toBeVisible();
  await expect(block(page).getByLabel("Название")).toHaveValue("Роспись по ткани");
});

test("a sending of the administrator without a connection leaves the sheet open", async ({
  page,
}) => {
  await signInAs(page, "Нина Полевая");
  await page.goto("/admin/person/olga-klyucheva/rate");
  await ready(page);
  const mark = page.locator(".sk1").first().getByRole("radio").nth(2);
  const saved = page.locator(".sfoot .save");
  // The sheet of the administrator is sent only whole.
  await fillHead(page.locator(".row.all"), 2);
  await expect(mark).toBeChecked();
  await expect(saved).toHaveText("Сохранено");
  await page.waitForLoadState("networkidle");
  expect(await sendOffline(page)).toEqual(["/api/trpc/adminSend"]);
  await expect(mark).toBeChecked();

  await page.getByRole("button", { name: "Очистить всё" }).click();
  await page.locator(".cfm").getByRole("button", { name: "Очистить" }).click();
  await expect(mark).not.toBeChecked();
  await expect(saved).toHaveText("Сохранено");
});
