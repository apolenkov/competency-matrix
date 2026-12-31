import { expect, type Page, test } from "@playwright/test";

import { required } from "../../src/logic/required.ts";
import {
  arrowGaps,
  checkLabels,
  horizontalOverflow,
  outsideOfCards,
  tapProblems,
  tornWords,
} from "./geometry.fixtures.ts";
import { ready, signInAs } from "./steps.fixtures.ts";

const ADMIN = "Нина Полевая";
const PERSON = "Игорь Лугов";
const PERSON_ID = "igor-lugov";
const SHOTS = new URL("../../.artifacts/people/final-shots", import.meta.url).pathname;

async function phone(page: Page, size: number): Promise<void> {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs(page, ADMIN);
  await page.goto("/admin/people");
  await ready(page);
  await page.addStyleTag({ content: `html { font-size: ${String(size)}% }` });
}

async function look(page: Page, name: string): Promise<void> {
  await ready(page);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" });
  expect.soft(await horizontalOverflow(page), name).toBe(0);
  expect.soft(await tapProblems(page), name).toEqual([]);
  expect.soft(await outsideOfCards(page), name).toEqual([]);
  expect.soft(await page.locator(".band,main").evaluateAll(tornWords), name).toEqual([]);
  await checkLabels(page, name);
}

function rowOf(page: Page, name: string) {
  return page.locator(".pl-row", { has: page.getByRole("link", { name, exact: true }) });
}

for (const size of [100, 160]) {
  const suffix = `phone-${String(size)}`;

  test(`the list, its windows and a removal fit a phone at ${String(size)} %`, async ({ page }) => {
    await phone(page, size);
    await look(page, `${suffix}-list`);
    const search = page.getByRole("searchbox", { name: "Найти человека" });
    await expect(search).toHaveAttribute("placeholder", "Поиск…");
    const field = required(await search.boundingBox());
    for (const name of [/^Фильтры$/u, /Новый человек$/u]) {
      const button = required(await page.getByRole("button", { name }).boundingBox());
      expect(button.width).toBeGreaterThanOrEqual(44);
      expect(Math.abs(button.y + button.height / 2 - field.y - field.height / 2)).toBeLessThan(1);
    }
    const first = await page.locator("[data-person]").first().boundingBox();
    expect(first?.y).toBeLessThan(size === 100 ? 250 : 550);
    // An open question hides the name, so the row is found by its person.
    const row = page.locator(`[data-person="${PERSON_ID}"]`);
    await expect(row.getByRole("button")).toHaveCount(1);
    await row.getByRole("button", { name: `Действия: ${PERSON}` }).click();
    const menu = page.getByRole("dialog", { name: PERSON });
    await expect(menu.getByRole("link")).toHaveText([/^Анализ/u, /^Изменить/u]);
    await look(page, `${suffix}-menu`);
    await menu.getByRole("button", { name: /^Удалить/u }).click();
    await expect(menu).toHaveCount(0);
    await expect(row.locator(".cfm")).toContainText("30 дней");
    await expect(row.getByRole("button", { name: "Отмена" })).toBeFocused();
    await look(page, `${suffix}-remove`);
    await page.keyboard.press("Escape");
    await expect(row.locator(".cfm")).toHaveCount(0);
    const actions = row.getByRole("button", { name: `Действия: ${PERSON}` });
    await expect(actions).toBeFocused();
    await page.keyboard.press("Enter");
    await menu.getByRole("button", { name: /^Удалить/u }).click();
    await row.getByRole("button", { name: "Отмена" }).click();
    await expect(actions).toBeFocused();
  });

  test(`a long name leaves the button of its row free at ${String(size)} %`, async ({ page }) => {
    await phone(page, size);
    const row = page.locator(`[data-person="${PERSON_ID}"]`);
    const name = row.locator(".pl-name");
    const menuButton = row.getByRole("button");
    await expect(name).toBeVisible();
    await expect(menuButton).toBeVisible();
    await name.evaluate((link) => {
      link.replaceChildren("Ш".repeat(24));
    });
    const text = required(await name.boundingBox());
    const button = required(await menuButton.boundingBox());
    expect(text.x + text.width).toBeLessThanOrEqual(button.x);
  });

  test(`the filters of a phone stand in a window at ${String(size)} %`, async ({ page }) => {
    await phone(page, size);
    const more = page.getByRole("button", { name: "Фильтры", exact: true });
    await more.focus();
    await page.keyboard.press("Enter");
    const lead = page.getByRole("combobox", { name: "Лид", exact: true });
    await expect(lead).toBeVisible();
    expect(await arrowGaps(page)).toEqual([12, 12, 12]);
    await look(page, `${suffix}-filters`);
    await lead.selectOption({ label: "Виктор Озеров" });
    await expect(page).toHaveURL(/\/admin\/people\?lead=[^&]+$/u);
    await page.keyboard.press("Escape");
    await expect(lead).toBeHidden();
    await expect(page.getByRole("button", { name: "Фильтры: Виктор Озеров" })).toBeFocused();
    await expect(page.locator(".pl-why")).toHaveText("Виктор Озеров");
    await look(page, `${suffix}-chosen`);
  });
}

test("a person on a phone has one line: the level, whom the rating waits for, or why there is none", async ({
  page,
}) => {
  await phone(page, 100);
  for (const [name, line] of [
    [ADMIN, /^администратор · вне оценки$/u],
    ["Анна Берёзова", /^\S+ · \S/u],
    ["Денис Полянский", /^самооценка в работе$/u],
    ["Ольга Ключева", /^ждёт оценки лида$/u],
    ["Виктор Озеров", /оценка скрыта$/u],
  ] as const)
    await expect(rowOf(page, name).locator(".pl-now")).toHaveText(line);
});

test("the search of a phone finds by a part of the name and survives the way back", async ({
  page,
}) => {
  await phone(page, 100);
  const search = page.getByRole("searchbox", { name: "Найти человека" });
  await search.fill("ЛУГ");
  await expect(page.locator(".pl-row")).toHaveCount(1);
  await page.getByRole("link", { name: PERSON, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: PERSON })).toBeVisible();
  await page.goBack();
  await expect(search).toHaveValue("ЛУГ");
  await expect(page.locator(".pl-row")).toHaveCount(1);
  await search.fill("нет такого");
  await expect(page.getByText("Нет людей по выбранным условиям.")).toBeVisible();
  await search.fill("");
  await expect(rowOf(page, ADMIN)).toHaveCount(1);
});

test("a phone turned wide closes the open window and gives the page back", async ({ page }) => {
  await phone(page, 100);
  for (const button of ["Фильтры", `Действия: ${PERSON}`]) {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByRole("button", { name: button }).click();
    const box = await page.getByRole("dialog").boundingBox();
    // The inner margin belongs to the window: a press there does not close it.
    await page.mouse.click(4, (box?.y ?? 0) + (box?.height ?? 0) - 4);
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.setViewportSize({ width: 900, height: 400 });
    await expect(page.locator("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "по лидам", exact: true }).click();
    await page.getByRole("button", { name: "по людям", exact: true }).click();
  }
});

test("the plus of a phone opens the form of a new person under the search", async ({ page }) => {
  await phone(page, 160);
  await page.getByRole("button", { name: "+ Новый человек" }).click();
  await expect(page.getByRole("textbox", { name: "Имя" })).toBeFocused();
  await look(page, "phone-160-new");
});
