import { expect, type Page, test } from "@playwright/test";

import { openAllTopics, openAnalysis as choosePerson, ready, signInAs } from "./steps.fixtures.ts";

const ADMIN = "Нина Полевая";
const EMPLOYEE = "Павел Рощин";
const WIDTHS = [360, 768, 1200, 1440] as const;

async function openAnalysis(page: Page): Promise<void> {
  await signInAs(page, ADMIN);
  await page.goto("/admin/analysis");
}

test("the shared text field preserves numeric entry and the fixed bottom threshold", async ({
  page,
}) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/dictionaries/grades");
  const levels = page.getByRole("region", { name: "Уровни по навыкам" });
  const bottom = levels.locator(".dg-row").filter({ hasText: /баллы от 0(?:\D|$)/u });
  await bottom.getByRole("button", { name: /^Изменить:/u }).click();
  const points = levels.getByRole("textbox", { name: "Баллы от" });
  await expect(points).toBeDisabled();
  await expect(points).toHaveValue("0");
  await levels.getByRole("button", { name: "Отмена" }).click();
  await levels.getByRole("button", { name: "+ Добавить" }).click();
  await expect(points).toBeEnabled();
  await expect(points).toHaveAttribute("inputmode", "numeric");
  await points.fill("123");
  await expect(points).toHaveValue("123");
  await levels.getByRole("button", { name: "Отмена" }).click();
  await expect(points).toHaveCount(0);
});

test("SaveBar keeps its primary action legible while editing a role", async ({ page }) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/roles");
  await page.locator("main a[href^='/admin/roles/']").first().click();
  await expect(page).toHaveURL(/\/admin\/roles\/[^/]+$/u);
  await page.getByRole("button", { name: "Изменить", exact: true }).click();
  const save = page.getByRole("region", { name: "Сохранение" }).getByRole("button", {
    name: "Сохранить",
  });
  await expect(save).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(save).toHaveCSS("background-color", "rgb(214, 16, 42)");
  await save.hover();
  await expect(save).toHaveCSS("background-color", "rgb(176, 13, 34)");
});

test("analysis counts describe the actual search and verdict scope", async ({ page }) => {
  await openAnalysis(page);
  await ready(page);
  const rows = page.locator(".al-rows .al-row");
  await expect(rows.first()).toBeVisible();
  const count = await rows.count();
  expect(count).toBeGreaterThan(1);
  const controls = page.getByRole("region", { name: "Фильтры оценок" });
  const search = controls.getByRole("searchbox", { name: "Найти человека" });
  const verdicts = controls.getByRole("group", { name: "Кого показать" });
  const status = controls.getByRole("status");
  await expect(status).toHaveText(`Показано ${count} из ${count}`);
  await search.fill("Несуществующий участник");
  await expect(rows).toHaveCount(0);
  await expect(status).toHaveText(`Показано 0 из ${count}`);
  await expect(verdicts.getByRole("button", { name: "Все 0" })).toBeVisible();
  await search.fill(EMPLOYEE);
  await expect(rows).toHaveCount(1);
  await expect(status).toHaveText(`Показано 1 из ${count}`);
  await expect(verdicts.getByRole("button", { name: "Все 1" })).toBeVisible();
  await page.reload();
  await expect(search).toHaveValue(EMPLOYEE);
  await expect(rows).toHaveCount(1);
  await controls.getByRole("button", { name: "Сбросить" }).click();
  await expect(rows).toHaveCount(count);
});

test("comparison metrics account for every compared skill at each width", async ({ page }) => {
  await openAnalysis(page);
  await choosePerson(page, EMPLOYEE);
  const detail = page.getByRole("region", { name: `Анализ: ${EMPLOYEE}` });
  const chips = detail.getByRole("group", { name: "Какие расхождения показать" });
  const summary = detail.getByText(/^Совпало \d+ из /u);
  await expect(summary).toBeVisible();
  const summaryText = await summary.innerText();
  const counters = await chips.locator("b").allTextContents();
  expect(counters).toHaveLength(4);
  const [equal = 0, total] = summaryText.match(/\d+/gu)?.map(Number) ?? [];
  const [different, self = 0, lead = 0, all] = counters.map(Number);
  expect(total).toBeGreaterThan(0);
  expect(equal + (different ?? 0)).toBe(total);
  expect(self + lead).toBe(different);
  // The last filter shows the skills one side has not marked as well.
  expect(all).toBeGreaterThanOrEqual(total ?? 0);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await expect(chips).toBeVisible();
    const overflow = await page
      .locator("html")
      .evaluate((root) => root.scrollWidth - root.ownerDocument.body.clientWidth);
    expect(overflow).toBe(0);
  }
  const filter = chips.getByRole("button", { name: /^Расхождения/u });
  await expect(filter).toHaveAttribute("aria-pressed", "true");
  await chips.getByRole("button", { name: /^Себе выше/u }).click();
  await expect(filter).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await expect(chips.getByRole("button", { name: /^Себе выше/u })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("bulk grading names the affected unanswered skills before a value is chosen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs(page, "Денис Полянский");
  await openAllTopics(page);
  await expect(page.getByRole("radio", { checked: true }).first()).toBeVisible();
  const topic = page.locator("section[data-topic]:has(.sk1:not(.done))").first();
  const count = await topic.locator(".sk1:not(.done)").count();
  expect(count).toBeGreaterThan(0);
  const name = (await topic.getAttribute("data-topic")) ?? "";
  expect(name).toBeTruthy();
  const head = topic.getByRole("group", {
    name: `Тема «${name}». Пустых для оценки: ${count}. Пустых вне фильтра: 0.`,
    exact: true,
  });
  await expect(head).toBeVisible();
  await head.locator(".mass").click();
  const levels = page.getByRole("dialog").locator("label");
  const targets = await levels.evaluateAll((buttons) =>
    buttons.map((button) => {
      const { width, height } = button.getBoundingClientRect();
      return Math.min(width, height);
    }),
  );
  expect(targets).toHaveLength(4);
  expect(Math.min(...targets)).toBeGreaterThanOrEqual(44);
});

test("skip link, modal popovers, progressbars and analysis links keep keyboard navigation intact", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs(page, ADMIN);
  await expect(page.locator("a.skip-link")).toHaveAttribute("href", "#main-content");
  await expect(page.locator("main#main-content")).toHaveCount(1);
  await expect(page.getByRole("progressbar").first()).toHaveAttribute("aria-valuenow", /\d+/u);

  await page.goto("/admin/analysis");
  await ready(page);
  await expect(page.locator(".al-rows a.al-row").first()).toHaveAttribute("href", /review=/u);
  await expect(page.locator(".al-sort-lbl")).toBeVisible();

  await page.goto("/admin/roles");
  await ready(page);
  await page.getByRole("button", { name: "+ Новая роль" }).click();
  await expect(page.locator(".rl-form-acts .btn")).toHaveCount(2);
  await page.getByRole("button", { name: "Отмена" }).click();

  await page.goto("/admin/person/denis-polyansky/rate");
  await ready(page);
  const opener = page.getByRole("button", { name: "Темы", exact: true });
  await opener.click();
  const dialog = page.getByRole("dialog", { name: "Темы" });
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  const close = dialog.getByRole("button", { name: "Закрыть" });
  await expect(close).toBeVisible();
  await expect(close).toBeFocused();
  await close.click();
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});
