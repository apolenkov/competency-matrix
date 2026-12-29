import { expect, type Page, test } from "@playwright/test";

import { measureContentReady } from "./content-ready.fixtures.ts";
import { DESKTOP, horizontalOverflow, PHONE, tapProblems } from "./geometry.fixtures.ts";
import { openAnalysis, openRating, ready, recordAnswers, signInAs } from "./steps.fixtures.ts";

const ADMIN = "Нина Полевая";
const LEAD = "Виктор Озеров";
const EMPLOYEE = "Павел Рощин";

async function switchTo(page: Page, name: string): Promise<void> {
  await page.context().clearCookies();
  await signInAs(page, name);
}

test("the administrator sees the summary and the journal", async ({ page }) => {
  await signInAs(page, ADMIN);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Дашборд");
  await expect(page.getByRole("region", { name: "По лидам" })).toBeVisible();
  await page.getByRole("link", { name: "Журнал", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Журнал");
  await expect(page.locator(".ad-log li").first()).toBeVisible();
});

test("the analysis carries no journal, and the journal section keeps it", async ({ page }) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/analysis");
  await openAnalysis(page, EMPLOYEE);
  await expect(page.getByRole("heading", { level: 2, name: EMPLOYEE })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Последние записи журнала" })).toHaveCount(0);
  await expect(page.locator(".ad-log")).toHaveCount(0);
  await page.getByRole("link", { name: "Журнал", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Журнал");
  await expect(page.locator(".ad-log li", { hasText: EMPLOYEE }).first()).toBeVisible();
});

async function checkOwnCard(page: Page, team: string, reviewer: string): Promise<void> {
  await switchTo(page, EMPLOYEE);
  await page.goto("/my/card");
  await ready(page);
  const card = page.getByRole("region", { name: EMPLOYEE, exact: true });
  await expect(card.getByText(team, { exact: true })).toBeVisible();
  await expect(card.getByText(reviewer, { exact: true })).toBeVisible();
}

test("the own card shows the team and reviewer before and after a transfer", async ({ page }) => {
  await checkOwnCard(page, "Без команды", "Проверяющий не назначен");
  await switchTo(page, ADMIN);
  await page.goto("/admin/people");
  await page.getByRole("link", { name: EMPLOYEE, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: EMPLOYEE })).toBeVisible();
  await page.getByLabel(`Команда: ${EMPLOYEE}`).selectOption({ label: "Платформа" });
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page).toHaveURL(/\/admin\/people$/u);
  await checkOwnCard(page, "Платформа", LEAD);
  // The lead gets the check through the team: the person rises in their group.
  await switchTo(page, LEAD);
  await expect(page.locator(".li", { hasText: EMPLOYEE })).toBeVisible();
});

/**
The fields of an open request are large enough for a finger, and nothing hangs over the edge.
*/
async function checkOnPhone(page: Page, picture: string): Promise<void> {
  await page.setViewportSize({ width: PHONE.width, height: 800 });
  expect(await tapProblems(page)).toEqual([]);
  expect(await horizontalOverflow(page)).toBe(0);
  await page.screenshot({ path: picture, fullPage: true });
  await page.addStyleTag({ content: "html { font-size: 160% }" });
  expect(await horizontalOverflow(page), "large text").toBe(0);
  await page.addStyleTag({ content: "html { font-size: 100% }" });
  await page.setViewportSize({ width: DESKTOP.width, height: 800 });
}

test("the administrator talks with the lead and keeps corrections private", async ({
  page,
}, info) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/analysis");
  await openAnalysis(page, EMPLOYEE);
  await expect(page.getByRole("heading", { level: 2, name: EMPLOYEE })).toBeVisible();

  const chips = page.getByRole("group", { name: "Какие расхождения показать" });
  const differences = chips.getByRole("button", { name: /^Расхождения/u });
  await expect(differences).toHaveAttribute("aria-pressed", "true");
  await chips.getByRole("button", { name: /^Себе выше/u }).click();
  await expect(differences).toHaveAttribute("aria-pressed", "false");
  await chips.getByRole("button", { name: /^Расхождения/u }).click();
  await expect(differences).toHaveAttribute("aria-pressed", "true");

  // The words beside the score count the same and lead there from the top, whatever the filter is.
  await chips.getByRole("button", { name: /^Все/u }).click();
  const apart = await differences.locator("b").innerText();
  const words = page.getByRole("link", { name: /^Разош/u });
  await expect(words).toHaveText(new RegExp(String.raw` ${apart} из \d+$`, "u"));
  await words.click();
  await expect(differences).toHaveAttribute("aria-pressed", "true");
  const heading = page.getByRole("heading", { name: "Самооценка и оценка лида" });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Начать разговор" })).toHaveCount(0);
  await expect(page.getByText("Разговор ещё не начат.")).toHaveCount(0);
  await expect(page.getByLabel("О чём договорились")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Выдать итог" })).toHaveCount(0);

  // Continue a conversation already opened in the training data.
  const participant = "Мария Снегова";
  await page.goto("/admin/analysis");
  await openAnalysis(page, participant);
  // A question can also be asked about a skill where both marks agree.
  await chips.getByRole("button", { name: /^Все/u }).click();
  const askRow = page
    .locator(".al-dr", { hasText: "совпало" })
    .filter({ has: page.getByRole("button", { name: /^Вопрос лиду: /u }) })
    .first();
  await askRow.getByRole("button", { name: /^Вопрос лиду: /u }).click();
  // The button gives way to the form, so the row is no longer found by the button.
  await page
    .getByRole("textbox", { name: /^Вопрос лиду по навыку: /u })
    .fill("Уточните, пожалуйста, оценку");
  await page.getByRole("button", { name: "Отправить", exact: true }).click();
  await expect(page.getByText("Просьба отправлена").first()).toBeVisible();

  await measureContentReady(page, () => switchTo(page, LEAD));
  const answers = recordAnswers(page);
  await openRating(page, participant);
  await expect(page.getByText("Уточните, пожалуйста, оценку")).toBeVisible();
  expect(await page.locator("body").innerText()).not.toMatch(/самооценк/iu);
  expect(await answers()).not.toMatch(/самооценк/iu);

  const correction = page.locator(".correction-item").first();
  await checkOnPhone(page, info.outputPath("correction-360.png"));
  const radios = correction.getByRole("radio");
  let isPicked = false;
  for (let index = 0; index < 4; index += 1) {
    if (!(await radios.nth(index).isChecked())) {
      await radios.nth(index).check();
      isPicked = true;
      break;
    }
  }
  expect(isPicked).toBe(true);
  await correction.getByRole("textbox").fill("Показал пример из работы");
  await correction.getByRole("button", { name: "Сохранить поправку" }).click();
  await expect(correction.getByText("Поправка сохранена")).toBeVisible();

  await page.context().clearCookies();
  await page.goto("/sign-in");
  const received = recordAnswers(page);
  await signInAs(page, participant);
  await expect(page.getByRole("link", { name: "Мой итог" })).toHaveCount(0);
  await page.goto("/my/result");
  await expect(page).toHaveURL(/\/my\/rating$/u);
  await page.waitForLoadState("networkidle");
  const sent = await received();
  expect(sent).toContain(participant);
  expect(sent).not.toContain("Показал пример из работы");
  expect(sent).not.toMatch(/assignedLevel|leadNote|leadAbove|isPreliminary/u);
});

test("the analysis opens nobody until a person is chosen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAs(page, ADMIN);
  await page.goto("/admin/analysis");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Анализ");
  await expect(page.getByRole("navigation", { name: "Люди" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Открыть анализ: /u })).toHaveCount(0);
  await expect(page.getByRole("button", { name: new RegExp(`^${EMPLOYEE}, `, "u") })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Анализ: /u })).toHaveCount(0);
  await expect(page.getByText("Просмотр записан в журнал")).toHaveCount(0);
  await page.goto("/admin/analysis?review=unknown-review");
  await expect(page.getByRole("navigation", { name: "Люди" })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Анализ: /u })).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/admin/analysis");
  // A phone with nobody chosen shows the list itself: there is no picker any more.
  await expect(page.getByRole("navigation", { name: "Люди" })).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(`^${EMPLOYEE}, `, "u") })).toBeVisible();
});

test("the filter and the search live through a person and die on a fresh entry from people", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAs(page, ADMIN);
  await page.goto("/admin/analysis");
  const silent = page
    .getByRole("group", { name: "Кого показать" })
    .getByRole("button", { name: /^Не готовы/u });
  await silent.click();
  await expect(silent).toHaveAttribute("aria-pressed", "true");
  const find = page.getByRole("searchbox", { name: "Найти человека" });
  await find.fill("Ольга");
  await openAnalysis(page, "Ольга Ключева");
  await expect(page.getByRole("region", { name: "Анализ: Ольга Ключева" })).toBeVisible();
  // The way back to the whole list keeps both the chosen filter and the search.
  await page.getByRole("link", { name: "← Все люди" }).click();
  await expect(silent).toHaveAttribute("aria-pressed", "true");
  await expect(find).toHaveValue("Ольга");
  // Visiting the journal and returning through the menu clears both filters.
  await page
    .getByRole("navigation", { name: "Разделы" })
    .getByRole("link", { name: "Журнал" })
    .click();
  await expect(page).toHaveURL(/\/admin\/journal$/u);
  await page.getByRole("link", { name: "Люди", exact: true }).click();
  await page.getByRole("button", { name: "Роли: Ольга Ключева" }).click();
  await page.locator(".pl-detail").getByRole("link", { name: "Анализ" }).click();
  await page.getByRole("link", { name: "← Все люди" }).click();
  await expect(silent).toHaveAttribute("aria-pressed", "false");
  await expect(find).toHaveValue("");
});

async function expectSameAnswer(page: Page, real: string, absent: string): Promise<void> {
  const [found, missing] = await Promise.all(
    [real, absent].map((id) => page.request.get(`/admin/person/${id}`)),
  );
  expect(found?.status(), real).toBe(missing?.status());
}

/**
A card of somebody else and an invented address end on one screen, with one way out of it.
*/
async function expectSameScreen(page: Page, paths: readonly string[]): Promise<void> {
  const screens = new Set<string>();
  for (const path of paths) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Страница не найдена");
    await expect(page.getByRole("navigation", { name: "Разделы" })).toBeVisible();
    await expect(page.getByRole("link", { name: "На главную" })).toHaveAttribute("href", "/");
    screens.add(await page.locator("body").innerText());
  }
  expect(screens.size).toBe(1);
}

test("a tech lead and an employee do not open the screens of the administrator", async ({
  page,
}) => {
  for (const name of [LEAD, "Денис Полянский"]) {
    await switchTo(page, name);
    for (const path of [
      "/admin",
      "/admin/teams",
      "/admin/analysis",
      "/admin/journal",
      "/admin/people",
      "/admin/roles",
      "/admin/dictionaries",
      "/admin/deleted",
    ]) {
      await page.goto(path);
      await expect(page.getByRole("main").getByRole("alert")).toContainText(
        "Это доступно только администратору",
      );
    }
    // A card answers the stranger as an absent address does, without saying whether they exist.
    for (const id of ["there-is-none", "anna-berezova", "anna-berezova/rate"]) {
      const answer = await page.request.get(`/admin/person/${id}`);
      expect(await answer.text(), id).not.toMatch(/Анна|Берёзова|example\.test/u);
    }
    await expectSameScreen(page, [
      "/admin/person/there-is-none",
      "/admin/person/anna-berezova",
      "/admin/person/anna-berezova/rate",
      "/there-is-none",
    ]);
    await expectSameAnswer(page, "anna-berezova", "there-is-none");
    await expectSameAnswer(page, "anna-berezova/rate", "there-is-none/rate");
    await expect(page.getByRole("button", { name: "+ Новая команда" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Создать команду" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "+ Новый человек" })).toHaveCount(0);
    await expect(page.getByLabel("Название")).toHaveCount(0);
  }
});

test("the phone menu opens the administrator journal", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs(page, ADMIN);
  await page.getByRole("button", { name: "Меню" }).click();
  await page.getByRole("link", { name: "Журнал", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/journal$/u);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Журнал");
});

test("product seniority follows the roles in both analysis lists and the detail", async ({
  page,
}) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/analysis");
  const line = "Продуктовый сеньор: Book search";
  await expect(page.locator(".al-rows .al-senior")).toHaveText(line);
  await openAnalysis(page, "Игорь Лугов");
  await expect(page.locator(".al-siderow[aria-current] .al-senior")).toHaveText(line);
  await expect(page.locator(".al-det .al-senior")).toHaveText(line);
});
