import { expect, type Locator, type Page, test } from "@playwright/test";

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

async function expectInsideBox(dialog: Locator, target: Locator): Promise<void> {
  const frame = await dialog.boundingBox();
  const item = await target.boundingBox();
  expect(frame).not.toBeNull();
  expect(item).not.toBeNull();
  expect(item?.y ?? -1).toBeGreaterThanOrEqual((frame?.y ?? 0) - 1);
  expect((item?.y ?? 0) + (item?.height ?? 0)).toBeLessThanOrEqual(
    (frame?.y ?? 0) + (frame?.height ?? 0) + 1,
  );
}

async function expectClearOfStickyBars(target: Locator): Promise<void> {
  const bounds = await target.evaluate((element) => {
    const head = document.querySelector(".shead")?.getBoundingClientRect().bottom ?? 0;
    const all = document.querySelector(".row.all");
    const stickyBottom =
      all !== null && getComputedStyle(all).position === "sticky"
        ? Math.max(head, all.getBoundingClientRect().bottom)
        : head;
    const footTop = document.querySelector(".sfoot")?.getBoundingClientRect().top ?? innerHeight;
    const box = element.getBoundingClientRect();
    return { top: box.top, bottom: box.bottom, stickyBottom, footTop };
  });
  expect(bounds.stickyBottom).toBeGreaterThan(0);
  expect(bounds.top).toBeGreaterThanOrEqual(bounds.stickyBottom);
  expect(bounds.bottom).toBeLessThanOrEqual(bounds.footTop);
}

async function openRateSheet(
  page: Page,
  size: { readonly width: number; readonly height: number },
): Promise<void> {
  await page.setViewportSize(size);
  await signInAs(page, ADMIN);
  await page.goto("/admin/person/denis-polyansky/rate");
  await ready(page);
  await openAllTopics(page);
}

test("overflowed topic dialog traps Tab and Shift+Tab, scrolls target into view, and focuses chosen topic", async ({
  page,
}) => {
  await openRateSheet(page, { width: 360, height: 800 });
  // Constrain panel height so close button and last topic overflow, and leave room below for full scrolling.
  await page.addStyleTag({
    content:
      ".pop.big.panel { max-height: 96px !important; } .sheet-main.wrap { padding-bottom: 100vh; }",
  });

  await page.getByRole("button", { name: "Темы", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Темы" });
  const close = dialog.getByRole("button", { name: "Закрыть" });
  const topics = dialog.getByRole("navigation", { name: "Темы" }).getByRole("button");
  const firstTopic = topics.first();
  const lastTopic = topics.last();
  await expect(close).toBeFocused();
  expect(await dialog.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);

  await page.keyboard.press("Shift+Tab");
  await expect(lastTopic).toBeFocused();
  await expectInsideBox(dialog, lastTopic);

  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await expectInsideBox(dialog, close);

  // Clicking the heading places focus on the container itself; Shift+Tab and Tab must still stay trapped.
  await dialog.getByRole("heading", { name: "Темы" }).click();
  await expect(dialog).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(lastTopic).toBeFocused();
  await expectInsideBox(dialog, lastTopic);

  await dialog.getByRole("heading", { name: "Темы" }).click();
  await expect(dialog).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();

  // Picking a non-last topic scrolls its heading clear of the sticky header and focuses it.
  await page.keyboard.press("Tab");
  await expect(firstTopic).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  const libraryHeading = page.locator('section[data-topic="Library"] .hd .nr');
  await expect(libraryHeading).toBeFocused();
  await expectClearOfStickyBars(libraryHeading);

  // Picking the last topic also focuses its heading clear of sticky bars.
  await page.getByRole("button", { name: "Темы", exact: true }).click();
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(lastTopic).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  const productsHeading = page.locator('section[data-topic="Продукты"] .hd .nr');
  await expect(productsHeading).toBeFocused();
  await expectClearOfStickyBars(productsHeading);
});

test("desktop topic sidebar focuses chosen non-last topic below both sticky header and sheet axis", async ({
  page,
}) => {
  await openRateSheet(page, { width: 1440, height: 900 });
  await page.addStyleTag({ content: ".sheet-main.wrap { padding-bottom: 100vh; }" });
  await page.locator("html").evaluate((root) => {
    root.ownerDocument.defaultView?.scrollTo(0, root.ownerDocument.body.scrollHeight);
  });

  const libraryLink = page.locator("nav.toc:visible").getByRole("button", { name: /^Library/u });
  await libraryLink.focus();
  await page.keyboard.press("Enter");
  const libraryHeading = page.locator('section[data-topic="Library"] .hd .nr');
  await expect(libraryHeading).toBeFocused();
  await expectClearOfStickyBars(libraryHeading);
});

test("mass refusal restores focus to opener or yields priority to confirmation", async ({
  page,
}) => {
  await openRateSheet(page, { width: 1440, height: 900 });
  // Keep shared E2E database clean while exercising offline local state.
  await page.context().setOffline(true);
  // Earlier scenarios may have filled the sheet; establish the empty case locally.
  const clear = page.getByRole("button", { name: "Очистить всё" });
  if (await clear.isVisible()) {
    await clear.click();
    await page.getByRole("button", { name: "Очистить", exact: true }).click();
  }

  // Without existing answers on the topic: focus returns straight to the opener button.
  const products = page.locator('section[data-topic="Продукты"]');
  await expect(products.locator(".sk1.done, .sk1.sent")).toHaveCount(0);
  const productsRefuse = products.locator(".hd .no");
  await productsRefuse.click();
  const dialog = page.getByRole("dialog", { name: "Не могу оценить" });
  const field = dialog.getByRole("textbox", { name: "Почему не можете оценить" });
  await expect(field).toBeFocused();
  await field.fill("не пересекались");
  await dialog.getByRole("button", { name: /^Не могу оценить · /u }).click();
  await expect(dialog).toHaveCount(0);
  await expect(products.locator(".cfm")).toHaveCount(0);
  await expect(productsRefuse).toBeFocused();

  // With an existing answer on the topic: confirmation line opens and owns focus, then Escape returns to opener.
  const library = page.locator('section[data-topic="Library"]');
  const mark = library.locator(".sk1").first().getByRole("radio").nth(1);
  await mark.click();
  await expect(mark).toBeChecked();
  const libraryRefuse = library.locator(".hd .no");
  await libraryRefuse.click();
  await expect(field).toBeFocused();
  await field.fill("нужно уточнить");
  await dialog.getByRole("button", { name: /^Не могу оценить · /u }).click();
  await expect(dialog).toHaveCount(0);
  const cancel = library.locator(".cfm").getByRole("button", { name: "Отмена" });
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(library.locator(".cfm")).toHaveCount(0);
  await expect(libraryRefuse).toBeFocused();
});

test("reduced motion suppresses animations on modal dialogs and backdrops", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs(page, ADMIN);
  await page.goto("/admin/people");
  await ready(page);
  await page.getByRole("button", { name: /^Фильтры/u }).click();
  const sheet = page.locator("dialog.low[open]");
  await expect(sheet).toBeVisible();
  expect(
    await sheet.evaluate((node) => [
      getComputedStyle(node).animationName,
      getComputedStyle(node, "::backdrop").animationName,
    ]),
  ).toEqual(["none", "none"]);
  await page.keyboard.press("Escape");

  await page.goto("/admin/person/denis-polyansky/rate");
  await ready(page);
  await page.getByRole("button", { name: "Оценить группу: навыки роли" }).click();
  const mass = page.locator("dialog.mass-dialog[open]");
  await expect(mass).toBeVisible();
  expect(
    await mass.evaluate((node) => [
      getComputedStyle(node).animationName,
      getComputedStyle(node, "::backdrop").animationName,
    ]),
  ).toEqual(["none", "none"]);
});
