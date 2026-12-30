// The screens of the administrator and of the tech lead say one thing of one person.
import { expect, test } from "@playwright/test";

import { DESKTOP, horizontalOverflow, LARGE_PHONE_TEXT, PHONE } from "./geometry.fixtures.ts";
import { libraryCounts } from "./role-counts.fixtures.ts";
import { openAnalysis, signInAs } from "./steps.fixtures.ts";

const ADMIN = "Нина Полевая";
const NOTE = "Проверяющий закреплён на эту оценку. Лид команды «Сервисы» — Нина Полевая";

test("the team list says the lead why the check of a person is theirs", async ({ page }) => {
  await signInAs(page, "Виктор Озеров");
  await page.goto("/group");
  const row = page.locator(".li", { hasText: "Ольга Ключева" });
  await expect(row.getByText(NOTE)).toBeVisible();
  // And the same row leads straight to the sheet: the person is one press from the rating.
  await row.click();
  await expect(page).toHaveURL(/\/group\/[^/]+\/rating$/u);
});

test("the analysis names the HR grade, the fixed check and the team of each", async ({ page }) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/analysis");
  // Nobody issues a result to this person: the scenarios share one database.
  const row = page.getByRole("link", { name: /^Игорь Лугов, /u });
  await expect(row).toBeVisible();
  await expect(page.locator(".al-head > span").first()).toHaveText("Человек");
  await expect(page.locator(".al-head .al-sort")).toHaveText(["Балл", "Расхождений", "Итог"]);
  await expect(page.locator('.al-head .al-sort[aria-pressed="true"]')).toHaveAttribute(
    "data-order",
    "desc",
  );
  await expect(page.locator(".al-axis").first()).toContainText("Junior");
  await openAnalysis(page, "Ольга Ключева");
  const card = page.getByRole("region", { name: "Анализ: Ольга Ключева" });
  await expect(card.locator(".al-scale").first()).toHaveAttribute(
    "aria-label",
    /Грейд Junior, для грейда уровень Junior/u,
  );
  await expect(card.getByRole("heading", { level: 3, name: "Какие роли подходят" })).toBeVisible();
  await expect(card.getByText(NOTE)).toBeVisible();
});

test("back in the browser brings the filter of the list back with its people", async ({ page }) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/analysis");
  const gap = page.getByRole("button", { name: /^Разошлись/u });
  const rows = page.locator(".al-rows .al-row");
  const all = await rows.count();
  await gap.click();
  await expect(page).toHaveURL(/filter=gap/u);
  await expect(rows).not.toHaveCount(all);
  const some = await rows.count();
  await rows.first().click();
  await expect(page.getByRole("region", { name: /^Анализ: /u })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/filter=gap/u);
  await expect(gap).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(some);
});

test("the card of the person leads to the analysis and keeps no comparison of its own", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs(page, ADMIN);
  await page.goto("/admin/people");
  await page.getByRole("link", { name: "Анна Берёзова", exact: true }).click();
  await expect(page.getByText("Расхождений нет")).toHaveCount(0);
  for (const label of ["Ссылка для входа", "Убрать из матрицы"]) {
    const button = page.getByRole("button", { name: label });
    await expect(button.getByText(label)).toBeVisible();
  }
  await page.getByRole("link", { name: "Анализ", exact: true }).last().click();
  await expect(page.getByRole("region", { name: "Анализ: Анна Берёзова" })).toBeVisible();
});

test("the people carry four columns, and the grade check stands in the analysis only", async ({
  page,
}) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/people");
  await expect(page.locator(".pl-labels span")).toHaveText([
    "Человек",
    "Роли с уровнем",
    "Продукты",
    "Состояние",
  ]);
  await expect(page.getByText(/грейд выше навыков|навыки выше грейда/iu)).toHaveCount(0);
  await page.getByRole("link", { name: "Игорь Лугов", exact: true }).click();
  await expect(page.locator(".pf-form")).toContainText("Грейд HR");
  await expect(page.locator(".pf-form")).not.toContainText(/Уровень|Итог|выше/u);
  await page.goto("/admin/analysis");
  const chips = page.getByRole("group", { name: "Кого показать" });
  await expect(chips.getByRole("button", { name: /разошлись [1-9]/iu })).toBeVisible();
  await chips.getByRole("button", { name: /^Не готовы/u }).click();
  await expect(page.getByRole("link", { name: /^Ольга Ключева, /u })).toBeVisible();
});

test("the Library role names every weighted skill and flags none as unscored", async ({ page }) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/roles");
  const row = page.getByRole("row", { name: /Каталогизатор/u });
  const { needed, scored } = libraryCounts();
  await expect(row).toContainText(String(needed));
  await expect(row).toContainText(String(scored));
  await row.getByRole("link", { name: "Каталогизатор" }).click();
  expect(needed).toBe(scored);
  await expect(page.getByText(`Нужных навыков: ${needed}, все входят в балл.`)).toBeVisible();
  const topics = page.locator(".rl-tphead");
  const heads = await topics.all();
  expect(heads.length).toBeGreaterThan(0);
  for (const topic of heads) await topic.click();
  await expect(page.locator(".rl-sk").first()).toBeVisible();
  await expect(page.getByText("в балл не входит", { exact: true })).toHaveCount(0);
});

test("the choice of a role says that it acts from the next assessment", async ({ page }) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/people");
  await page.getByRole("link", { name: "Анна Берёзова", exact: true }).click();
  await expect(page.getByText("Действует со следующей оценки")).toBeVisible();
});

const SHOTS = new URL("../../.artifacts/analysis-rows", import.meta.url).pathname;
test("analysis shows each match under the name and repeats it beside the detail", async ({
  page,
}) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/analysis");
  const row = page.locator(".al-rows .al-row:has(.al-match + .al-match)").first();
  await expect(row).toBeVisible();
  const roles = await row.locator(".al-match").allTextContents();
  await expect(row.locator(".al-strip i")).toHaveCount(roles.length);
  for (const { width, text } of [DESKTOP, PHONE, LARGE_PHONE_TEXT]) {
    await page.setViewportSize({ width, height: 900 });
    await page.addStyleTag({ content: `html { font-size: ${text}% }` });
    await row.evaluate((element) => {
      element.scrollIntoView({ block: "start" });
    });
    expect(await horizontalOverflow(page)).toBe(0);
    await page.screenshot({ path: `${SHOTS}/${width}-${text}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addStyleTag({ content: "html { font-size: 100% }" });
  await row.click();
  const selected = page.locator('.al-siderow[aria-current="true"]');
  await expect(selected.locator(".al-match")).toHaveText(roles);
  await selected.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/side.png` });
});
