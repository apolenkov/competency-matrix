// What the administrator writes in the catalogue is on the open sheet after the next load, as plain text.
import { expect, type Page, test } from "@playwright/test";

import { openAllTopics, ready, signInAs } from "./steps.fixtures.ts";

const TOPIC = "Library";
const SKILL = "Find a book on the shelf";
const WORDS = "<b>Наше</b> пояснение о полках";

async function writeAbout(page: Page, words: string): Promise<string> {
  await signInAs(page, "Нина Полевая");
  await page.goto("/admin/roles");
  await ready(page);
  await page.getByRole("button", { name: `Навыки темы: ${TOPIC}` }).click();
  await page.getByRole("button", { name: `Изменить навык «${SKILL}»`, exact: true }).click();
  const about = page.getByLabel("Пояснение");
  const before = await about.inputValue();
  await about.fill(words);
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(about).toHaveCount(0);
  await page.context().clearCookies();
  return before;
}

async function expectOnSheet(page: Page, words: string): Promise<void> {
  await signInAs(page, "Денис Полянский");
  await page.goto("/my/rating");
  await ready(page);
  await openAllTopics(page);
  await page.getByRole("button", { name: SKILL, exact: true }).click();
  const shown = page.locator(".skill-details .explanation");
  await expect(shown).toHaveText(words);
  await expect(shown.locator("b")).toHaveCount(0);
  await page.context().clearCookies();
}

test("an edited explanation is on the open sheet at once and stays plain text", async ({
  page,
}) => {
  const before = await writeAbout(page, WORDS);
  await expectOnSheet(page, WORDS);
  await writeAbout(page, before);
  await expectOnSheet(page, before);
});

test("the dictionary of products holds those of the questionnaire", async ({ page }) => {
  await signInAs(page, "Денис Полянский");
  await page.goto("/my/rating");
  await ready(page);
  await openAllTopics(page);
  const names = await page.locator('[data-topic="Продукты"] .sk1 .nm').allInnerTexts();
  expect(names.length).toBeGreaterThan(0);
  await page.context().clearCookies();
  await signInAs(page, "Нина Полевая");
  await page.goto("/admin/dictionaries");
  await ready(page);
  for (const name of names) {
    const remove = page.getByRole("button", { name: `Удалить: ${name}`, exact: true });
    await expect(remove).toBeVisible();
  }
});
