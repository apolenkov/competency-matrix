/**
The question on the spot: it takes the place of what it asks about, so the screen under it does not move.
*/
import { expect, type Locator, type Page, test } from "@playwright/test";

import { openAllTopics, openCard, ready, signInAs, withRatingRefresh } from "./steps.fixtures.ts";

const SIZES = [
  { width: 1440, height: 900, text: 100 },
  { width: 360, height: 800, text: 100 },
  { width: 360, height: 800, text: 160 },
] as const;

async function resize(page: Page, { width, height, text }: (typeof SIZES)[number]): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.reload();
  await ready(page);
  await page.addStyleTag({ content: `html { font-size: ${String(text)}% }` });
}

/**
The way back stands on one line with the deed.
*/
async function checkAnswers(page: Page, opener: Locator, deed: string): Promise<void> {
  const buttons = page.locator(".cfm").getByRole("button");
  await expect(buttons).toHaveCount(2);
  const [cancel, confirm] = [
    await buttons.first().boundingBox(),
    await buttons.last().boundingBox(),
  ];
  expect(cancel?.y).toBe(confirm?.y);
  await checkFocus(page, opener, deed);
}

/**
The way back stands first and holds the focus; Escape gives it back to the button that has asked.
*/
async function checkFocus(page: Page, opener: Locator, deed: string): Promise<void> {
  const buttons = page.locator(".cfm").getByRole("button");
  await expect(buttons).toHaveText(["Отмена", deed]);
  await expect(buttons.first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(buttons).toHaveCount(0);
  await expect(opener).toBeFocused();
}

test("the questions of the sheet move no row", async ({ page }) => {
  await signInAs(page, "Денис Полянский");
  await page.goto("/my/rating");
  for (const size of SIZES) {
    await resize(page, size);
    await openAllTopics(page);
    await expect(page.getByRole("button", { name: "Оценить группу: навыки роли" })).toBeVisible();
    const first = page.locator(".sk1").first();
    const before = await first.boundingBox();
    const clear = page.getByRole("button", { name: "Очистить всё" });
    await clear.click();
    expect(await first.boundingBox()).toEqual(before);
    await checkAnswers(page, clear, "Очистить");
    await expect(page.getByRole("button", { name: "Отправить", exact: true })).toHaveCount(0);
    await expect(page.locator(".sfoot").getByRole("link", { name: "История" })).toBeVisible();
  }
});

interface Place {
  readonly opener: Locator;
  readonly deed: string;
  /**
  What to press after a reload before the button shows.
  */
  readonly open?: () => Promise<void>;
}

/**
Asks on every size and leaves by Escape. In a narrow card with large letters the answers stand in a column.
*/
async function checkWayBack(page: Page, { open, opener, deed }: Place): Promise<void> {
  for (const size of SIZES) {
    await resize(page, size);
    await open?.();
    await opener.click();
    await checkFocus(page, opener, deed);
  }
}

test("a cancelled question gives the focus back to the button it covered", async ({ page }) => {
  await signInAs(page, "Нина Полевая");
  await page.goto("/admin/dictionaries");
  const value = page.getByRole("button", { name: "Удалить: Клуб чтения", exact: true });
  await checkWayBack(page, { opener: value, deed: "Удалить" });

  await page.goto("/admin/roles");
  await page.locator(".rl-table .rl-open").first().click();
  await expect(page).toHaveURL(/\/admin\/roles\/[^/]+$/u);
  const skill = page.getByRole("button", { name: /^Удалить навык/u }).first();
  const open = () => page.locator(".rl-tphead").first().click();
  await checkWayBack(page, { opener: skill, deed: "Удалить", open });

  await openCard(page, "Нина Полевая");
  const saving = page.getByRole("button", { name: "Сохранить", exact: true });
  const fill = async (): Promise<void> => {
    await page.getByLabel("Почта").fill("nina-new@example.test");
  };
  await checkWayBack(page, { opener: saving, deed: "Да, сохранить", open: fill });

  await page.context().clearCookies();
  await signInAs(page, "Ольга Ключева");
  await page.goto("/my/rating");
  await checkWayBack(page, {
    opener: page.getByRole("button", { name: "Очистить всё" }),
    deed: "Очистить",
  });
});

test("a restore question closes when a different action asks for confirmation", async ({
  page,
}) => {
  await signInAs(page, "Ольга Ключева");
  await page.goto("/my/rating");
  await openAllTopics(page);
  const chosen = page.locator('.sk1.done [role="radio"][aria-checked="false"]').first();
  await withRatingRefresh(page, () => chosen.click());
  await page.locator("#sheet-history > summary").click();
  await page.getByRole("button", { name: "Сравнить", exact: true }).first().click();
  await expect(page.getByRole("group", { name: "Вернуть эту версию?" })).toBeVisible();
  const clear = page.getByRole("button", { name: "Очистить всё" });
  await clear.click();
  await expect(page.locator(".cfm")).toHaveCount(1);
  await expect(page.locator(".rev-preview")).toHaveCount(0);
  await checkFocus(page, clear, "Очистить");
});

test("the question about a role closes the one about its skill", async ({ page }) => {
  await signInAs(page, "Нина Полевая");
  await page.goto("/admin/roles");
  await page.locator(".rl-table .rl-open").first().click();
  await expect(page).toHaveURL(/\/admin\/roles\/[^/]+$/u);
  await ready(page);
  const role = page.getByRole("button", { name: "Удалить", exact: true }).first();
  await page.locator(".rl-tphead").first().click();
  await page
    .getByRole("button", { name: /^Удалить навык/u })
    .first()
    .click();
  await expect(page.getByRole("group", { name: /^Удалить навык/u })).toBeVisible();
  await role.click();
  await expect(page.locator(".cfm")).toHaveCount(1);
  await expect(page.getByRole("group", { name: /^Удалить навык/u })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator(".cfm")).toHaveCount(0);
  await expect(role).toBeFocused();
});

test("a double click on clearing only asks", async ({ page }) => {
  await signInAs(page, "Денис Полянский");
  await page.goto("/my/rating");
  await ready(page);
  await openAllTopics(page);
  const before = await page.locator(".sk1.done").count();
  expect(before).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Очистить всё" }).dblclick();
  await expect(page.locator(".row.all .cfm")).toBeVisible();
  await expect(page.locator(".sk1.done")).toHaveCount(before);
  await expect(page.locator(".shead")).toBeVisible();
});

test("the question about the removal stands in the place of the tools", async ({ page }) => {
  await signInAs(page, "Нина Полевая");
  await openCard(page, "Игорь Лугов");
  for (const size of SIZES) {
    await resize(page, size);
    const facts = page.locator(".pf-form");
    const before = await facts.boundingBox();
    const remove = page.getByRole("button", { name: "Убрать из матрицы" });
    await remove.click();
    const after = await facts.boundingBox();
    // On a wide screen the two lines of the question are a little higher than the row of the tools.
    expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(24);
    await checkAnswers(page, remove, "Удалить");
  }
});
