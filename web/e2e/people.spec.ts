import { expect, type Page, test } from "@playwright/test";

import {
  arrowGaps,
  horizontalOverflow,
  outsideOfCards,
  stateShifts,
  tornWords,
} from "./geometry.fixtures.ts";
import { ready, signInAs } from "./steps.fixtures.ts";

const ADMIN = "Нина Полевая";
const PERSON = "Игорь Лугов";
const SHOTS = new URL("../../.artifacts/people/final-shots", import.meta.url).pathname;
const SCREENS = [
  { width: 1440, size: 100 },
  { width: 768, size: 100 },
  { width: 360, size: 100 },
  { width: 360, size: 160 },
];
const WIDE = SCREENS.filter((screen) => screen.width > 760);
const VIEWS = [
  ["people", "по людям"],
  ["roles", "по ролям"],
  ["leads", "по лидам"],
] as const;
// Everybody of the training data in the assessment: the word of the summary and both states of the list.
const STATES = [
  ["anna-berezova", "оценена", "Сам: естьЛид: есть"],
  ["denis-polyansky", "Оценить", "Сам: ждёмЛид: ждём"],
  ["igor-lugov", "оценён", "Сам: естьЛид: есть"],
  ["maria-snegova", "оценена", "Сам: естьЛид: есть"],
  ["olga-klyucheva", "Оценить", "Сам: естьЛид: ждём"],
  ["pavel-roshchin", "оценён", "Сам: естьЛид: есть"],
  ["viktor-ozerov", "Оценить", "оценка скрыта"],
] as const;

function spacingErrors(groups: Element[]): string[] {
  return groups.flatMap((group) => {
    const minimum = group.matches(".pl-page,.sum-grid,.pl-detail,.sum-team,.sum-total") ? 16 : 8;
    const boxes = Array.from(group.children, (child) => child.getBoundingClientRect()).filter(
      (box) => box.width > 0 && box.height > 0,
    );
    return boxes.flatMap((box, index) => {
      const before = boxes[index - 1];
      if (before === undefined) return [];
      const gap = Math.max(
        box.left - before.right,
        box.top - before.bottom,
        before.left - box.right,
      );
      return gap < minimum - 0.1 ? group.className + " " + String(gap) : [];
    });
  });
}

async function capture(page: Page, name: string): Promise<void> {
  await ready(page);
  await page.locator("body").evaluate(async (body) => {
    await body.ownerDocument.fonts.ready;
  });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true, animations: "disabled" });
  const groups = page.locator(
    ".tabs,.pl-page,.pl-line,.pl-switch,.pl-filters,.pl-roles,.pl-products,.pl-detail,.sum-grid,.sum-team,.sum-total,.sum-members,.sum-member",
  );
  expect.soft(await groups.evaluateAll(spacingErrors), name).toEqual([]);
  expect.soft(await horizontalOverflow(page), name).toBe(0);
  expect.soft(await outsideOfCards(page), name).toEqual([]);
  expect.soft(await page.locator(".band,main").evaluateAll(tornWords), name).toEqual([]);
}

async function members(page: Page): Promise<string[]> {
  const lines = await page.locator("[data-person]").evaluateAll((elements) =>
    elements.map((element) => {
      const states = element.querySelector(
        ":scope > .tag, :scope > .sum-go, :scope > .pl-line > .pl-states",
      );
      return `${element.dataset.person ?? ""} ${states?.textContent ?? ""}`;
    }),
  );
  return [...new Set(lines)].toSorted((a, b) => a.localeCompare(b));
}

// A narrow screen offers the grouping as one list in a window, a wide one as three buttons.
async function show(page: Page, title: string): Promise<void> {
  const list = page.getByRole("combobox", { name: "Показать", exact: true });
  const filters = page.getByRole("button", { name: /^Фильтры/u });
  if (await filters.isVisible()) {
    await filters.click();
    await list.selectOption({ label: title });
    await expect(list.locator("option:checked")).toHaveText(title);
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
    return;
  }
  const button = page.getByRole("button", { name: title, exact: true });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
}

async function zoom(page: Page, size: number): Promise<void> {
  await ready(page);
  await page.addStyleTag({ content: `html { font-size: ${String(size)}% }` });
}

async function checkDashboard(page: Page): Promise<void> {
  await expect(page.locator(".sum-team").first()).toBeVisible();
  // Nobody outside the assessment and no copy of the menu.
  await expect(page.locator(".sum-name", { hasText: ADMIN })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Все люди" })).toHaveCount(0);
  // Cards that begin on one line keep their bars and their people on one line as well.
  const uneven = await page.locator(".sum-team").evaluateAll((cards) => {
    const tops = cards.map((card) =>
      [card, card.querySelector(".pr"), card.querySelector(".sum-members")].map((part) =>
        Math.round(part?.getBoundingClientRect().top ?? 0),
      ),
    );
    return tops.filter(([card, ...parts]) =>
      tops.some(([other, ...others]) => card === other && String(parts) !== String(others)),
    );
  });
  expect(uneven).toEqual([]);
  await expect(page.locator(".ad-period-bar")).toContainText(
    "Когда все оценены, подведите итоги: ответы больше не меняются",
  );
}

async function checkRoles(page: Page): Promise<void> {
  const person = page.locator(".pl-row", { hasText: PERSON });
  const roles = person.locator(".pl-roles > span");
  await expect(roles).toHaveCount(2);
  await expect(roles.last()).toHaveText(/^ещё \d+ рол(?:ь|и|ей)$/u);
  const label = await roles.last().innerText();
  const count = Number(label.split(" ", 2)[1]);
  await person.locator(".pl-open").click();
  const details = page.locator(".pl-growth b");
  await expect(details).toHaveCount(count + 1);
  await expect(details.first()).toHaveText(await roles.first().innerText());
}

for (const { width, size } of SCREENS) {
  const suffix = `${String(width)}-${String(size)}`;
  test(`summary and all groupings fit ${suffix} and agree`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signInAs(page, ADMIN);
    await zoom(page, size);
    await expect(page.locator("body")).not.toContainText(/период/iu);
    await expect(page.locator('.band a[href="/admin/analysis"]')).toHaveText("Анализ");
    await capture(page, `summary-${suffix}`);
    await checkDashboard(page);
    const counts = await page.locator(".sum-total h2").innerText();
    expect(counts).toBe("Оценены 4 из 7");
    expect(await members(page)).toEqual(STATES.map(([id, word]) => `${id} ${word}`));
    const expected = STATES.map(([id, , states]) => `${id} ${states}`);
    await page.goto("/admin/people");
    await zoom(page, size);
    for (const [key, title] of VIEWS) {
      await show(page, title);
      await expect(page.locator(".head-line .sub")).toHaveText(counts);
      // The dashboard counts only those in the assessment; the administrator stands outside it.
      const listed = await members(page);
      expect(listed.filter((line) => !line.endsWith("вне оценки"))).toEqual(expected);
      if (width > 760) expect(new Set(await stateShifts(page))).toEqual(new Set([0]));
      await capture(page, `${key}-${suffix}`);
    }
    // On a phone the roles of a person stand on the card and in the analysis.
    if (width <= 760) return;
    await checkRoles(page);
    await expect(page.locator(".pl-detail")).toContainText("Что развивать");
    await capture(page, `open-${suffix}`);
  });
}

test("both filters survive reload and a grouped row opens its comparison", async ({ page }) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/people");
  await show(page, "по ролям");
  await page
    .getByRole("combobox", { name: "Лид", exact: true })
    .selectOption({ label: "Виктор Озеров" });
  await page
    .getByRole("combobox", { name: "Продукт", exact: true })
    .selectOption({ label: "Старая книга" });
  await expect(page).toHaveURL(/group=roles&lead=.+&product=.+/u);
  await page.reload();
  const matches = page.locator(".pl-row", { hasText: PERSON });
  await expect(matches.first()).toBeVisible();
  expect(await matches.count()).toBeGreaterThan(1);
  await expect(page.locator(".pl-row", { hasText: "Анна Берёзова" })).toHaveCount(0);
  await matches.first().locator(".pl-open").click();
  await expect(page.getByRole("button", { name: "по людям" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const roles = await page.locator(".pl-growth b").allTextContents();
  expect(roles.length).toBeGreaterThan(1);
  await page.locator(".pl-detail").getByRole("link", { name: "Анализ" }).click();
  await expect(page.getByRole("region", { name: /^Анализ: /u })).toBeVisible();
  await ready(page);
  await expect(page.locator(".al-roles")).toBeVisible();
  await page.locator(".al-roles").screenshot({ path: `${SHOTS}/comparison.png` });
  const lines = await page
    .locator(".al-role")
    .evaluateAll((items) =>
      items.map((item) => [
        item.firstElementChild?.textContent.split(" · ", 1)[0],
        item.lastElementChild?.textContent,
      ]),
    );
  for (const text of roles) {
    const [name, level] = text.split(" · ", 2);
    expect(lines).toContainEqual([name, level]);
  }
});

test("the name opens the card in every grouping, the arrow keeps the roles", async ({ page }) => {
  await signInAs(page, ADMIN);
  for (const [key] of VIEWS) {
    await page.goto(`/admin/people?group=${key}`);
    await page.getByRole("link", { name: PERSON, exact: true }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: PERSON })).toBeVisible();
  }
  await page.goto("/admin/people");
  await ready(page);
  const arrow = page.getByRole("button", { name: `Роли: ${PERSON}` });
  await page.getByRole("link", { name: PERSON, exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(arrow).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(arrow).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".pl-detail")).toBeVisible();
  // The rest of the line answers as the arrow does.
  await page
    .locator(".pl-row", { hasText: PERSON })
    .locator(".pl-line > .pl-states")
    .click({ force: true });
  await expect(page.locator(".pl-detail")).toHaveCount(0);
});

test("summary offers both actions and a person card can change several products", async ({
  page,
}) => {
  await signInAs(page, ADMIN);
  await expect(page.locator(".ad-period-bar button")).toHaveText([
    "Зафиксировать на дату",
    "Подвести итоги",
  ]);
  await page.getByRole("button", { name: "Подвести итоги" }).click();
  await expect(page.locator(".ad-period-bar")).toContainText(
    "Ответы больше нельзя будет изменить. Продолжить?",
  );
  await expect(page.locator(".ad-period-bar .cfm button")).toHaveText(["Отмена", "Подвести итоги"]);
  await page.getByRole("link", { name: "Люди", exact: true }).click();
  const open = () => page.getByRole("link", { name: PERSON, exact: true }).click();
  await open();
  for (const name of ["Клуб чтения", "Старая книга"])
    await expect(page.getByLabel(name, { exact: true })).toBeChecked();
  await page.locator(".pf-products").screenshot({ path: `${SHOTS}/products.png` });
  await page.getByLabel("Старая книга", { exact: true }).uncheck();
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  // The save leads back to the list, where the products of the person stand.
  const row = page.locator(".pl-row", { hasText: PERSON });
  await expect(row).not.toContainText("Старая книга");
  await open();
  await page.getByLabel("Старая книга", { exact: true }).check();
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(row).toContainText("Старая книга");
  // Adding one product back must not lose the other one.
  await open();
  for (const name of ["Клуб чтения", "Старая книга"])
    await expect(page.getByLabel(name, { exact: true })).toBeChecked();
});

test("the arrows of the lists stand clear of the frame on a wide screen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAs(page, ADMIN);
  await page.goto("/admin/people");
  await ready(page);
  await expect(page.getByRole("button", { name: "по ролям", exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Показать", exact: true })).toBeHidden();
  await expect(page.getByRole("button", { name: /^Фильтры/u })).toBeHidden();
  expect(await arrowGaps(page)).toEqual([12, 12]);
});

// The selection and the opened person, as the screen shows them again.
async function expectKept(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/admin\/people\?lead=[^&]+&person=[^&]+$/u);
  await expect(page.getByRole("combobox", { name: "Лид", exact: true })).not.toHaveValue("");
  await expect(page.locator(".pl-detail")).toBeVisible();
  await expect(page.locator(".pl-row .nm", { hasText: "Нина Полевая" })).toHaveCount(0);
}

test("«back» keeps the selection, and the menu brings the whole list", async ({ page }) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/people");
  await page
    .getByRole("combobox", { name: "Лид", exact: true })
    .selectOption({ label: "Виктор Озеров" });
  await page.locator(".pl-row", { hasText: PERSON }).locator(".pl-open").click();
  await page.getByRole("link", { name: PERSON, exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/person\//u);
  await page.goBack();
  await expectKept(page);
  await page.locator(".pl-detail").getByRole("link", { name: "Анализ" }).click();
  await expect(page.getByRole("region", { name: /^Анализ: /u })).toBeVisible();
  await ready(page);
  await expect(page.locator(".al-roles")).toBeVisible();
  await page.goBack();
  await expectKept(page);
  await page.getByRole("link", { name: "Люди", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/people$/u);
  await expect(page.getByRole("combobox", { name: "Лид", exact: true })).toHaveValue("");
  await expect(page.locator(".pl-detail")).toHaveCount(0);
  await expect(page.locator(".pl-row .nm", { hasText: "Нина Полевая" })).toHaveCount(1);
});

test("row actions open the existing editor and confirm removal in place", async ({ page }) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/people");
  await ready(page);
  const row = page.locator(".pl-row", { hasText: PERSON });
  await row.getByRole("link", { name: "Изменить" }).click();
  await expect(page.getByLabel("Старая книга", { exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Отмена", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/people$/u);
  await ready(page);
  const remove = row.getByRole("button", { name: "Удалить" });
  await remove.click();
  await expect(row.locator(".cfm")).toContainText(PERSON);
  await expect(row.locator(".cfm")).toContainText("оценки останутся в журнале");
  await expect(row.locator(".cfm")).toContainText("30 дней");
  await page.keyboard.press("Escape");
  await expect(remove).toBeFocused();
  await expect(page.locator(".pl-detail")).toHaveCount(0);
});

for (const { width, size } of WIDE) {
  const suffix = `${String(width)}-${String(size)}`;
  test(`row actions and removal fit ${suffix}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signInAs(page, ADMIN);
    await page.goto("/admin/people");
    await zoom(page, size);
    const row = page.locator(".pl-row").first();
    await expect(row.locator(".pl-name")).toBeVisible();
    await expect(row.locator(".pl-actions > *")).toHaveText(["Изменить", "Удалить"]);
    await capture(page, `actions-${suffix}`);
    await row.getByRole("button", { name: "Удалить" }).click();
    await expect(row.locator(".cfm")).toContainText("30 дней");
    await capture(page, `remove-${suffix}`);
    await row.getByRole("button", { name: "Отмена" }).click();
    await expect(row.locator(".cfm")).toHaveCount(0);
  });
}

test("row actions show a refusal and remove a newly created person", async ({ page }) => {
  const name = "Учебный Пример";
  await signInAs(page, ADMIN);
  await page.goto("/admin/people");
  await page.getByRole("button", { name: "+ Новый человек" }).click();
  await page.getByLabel("Имя").fill(name);
  await page.getByRole("button", { name: "Создать человека" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await page.goto("/admin/people");
  const own = page.locator(".pl-row", { has: page.locator(".pl-name", { hasText: ADMIN }) });
  await own.getByRole("button", { name: "Удалить" }).click();
  await own.locator(".cfm").getByRole("button", { name: "Удалить" }).click();
  await expect(own.locator(".cfm")).toContainText("Себя удалить нельзя");
  await own.getByRole("button", { name: "Отмена" }).click();
  const row = page.locator(".pl-row", { hasText: name });
  await row.getByRole("button", { name: "Удалить" }).click();
  await row.locator(".cfm").getByRole("button", { name: "Удалить" }).click();
  await expect(row).toHaveCount(0);
  await expect(own.locator(".pl-name")).toBeVisible();
});
