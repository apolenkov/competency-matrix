import { expect, type Locator, type Page, test } from "@playwright/test";

import {
  DESKTOP,
  horizontalOverflow,
  LARGE_PHONE_TEXT,
  outsideOfCards,
  PHONE,
  tornWords,
} from "./geometry.fixtures.ts";
import { ready, signInAs } from "./steps.fixtures.ts";

const ADMIN = "Нина Полевая";
const LEAD = "Виктор Озеров";
const FREE = "Павел Рощин";
const PLATFORM = "Платформа";
const NOBODY = "Без команды";
const SHOTS = new URL("../../.artifacts/shots", import.meta.url).pathname;
const SCREENS = [DESKTOP, PHONE, LARGE_PHONE_TEXT];

async function openTeams(page: Page): Promise<void> {
  await signInAs(page, ADMIN);
  await page.goto("/admin/teams");
  await ready(page);
}

function team(page: Page, name: string): Locator {
  return page.getByRole("region", { name: `Команда: ${name}`, exact: true });
}

function noTeam(page: Page): Locator {
  return page.getByRole("region", { name: NOBODY, exact: true });
}

function teamOf(page: Page, person: string): Locator {
  return page.getByRole("combobox", { name: `Команда: ${person}`, exact: true });
}

function personIn(block: Locator, person: string): Locator {
  return block.getByRole("link", { name: person, exact: true });
}

/**
The scenario of the person card has moved the free person into a team: the teams start without them.
*/
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await openTeams(page);
  await teamOf(page, FREE).selectOption({ label: NOBODY });
  await expect(personIn(noTeam(page), FREE)).toBeVisible();
  await page.close();
});

async function createTeam(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "+ Новая команда" }).click();
  await page.getByLabel("Название").fill(name);
  await page.getByRole("button", { name: "Создать команду" }).click();
  await expect(team(page, name)).toBeVisible();
}

async function deleteTeam(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: `Удалить: ${name}` }).click();
  await page.locator(".cfm").getByRole("button", { name: "Удалить" }).click();
  await expect(team(page, name)).toHaveCount(0);
}

/**
The training people are shared by all the scenarios: a person made here leaves with the scenario.
*/
async function deletePerson(page: Page, name: string): Promise<void> {
  await page.getByRole("link", { name, exact: true }).click();
  await page.getByRole("button", { name: "Убрать из матрицы" }).click();
  await page.locator(".cfm").getByRole("button", { name: "Удалить" }).click();
  await expect(page).toHaveURL(/\/admin\/people$/u);
}

test("the administrator adds a team and people on one screen and moves a person by the list", async ({
  page,
}) => {
  await signInAs(page, ADMIN);
  await page.getByRole("link", { name: "Люди", exact: true }).click();
  await page.getByRole("link", { name: "Команды", exact: true }).click();
  await createTeam(page, "Ядро");
  // The next step after a new team is its people: the cursor already stands there.
  const add = page.getByRole("button", { name: "+ Добавить человека: Ядро" });
  await expect(add).toBeFocused();
  await add.click();
  await team(page, "Ядро").getByRole("button", { name: "Новый человек", exact: true }).click();
  const form = page.getByRole("form", { name: "Новый человек" });
  await expect(form.getByLabel("Команда")).toHaveValue(/.+/u);
  await form.getByLabel("Имя").fill("Вера Полякова");
  await form.getByLabel("Имя").press("Enter");
  await expect(personIn(team(page, "Ядро"), "Вера Полякова")).toBeVisible();
  await expect(teamOf(page, "Вера Полякова")).toBeFocused();

  await teamOf(page, "Вера Полякова").selectOption({ label: PLATFORM });
  await expect(personIn(team(page, PLATFORM), "Вера Полякова")).toBeVisible();
  await expect(team(page, "Ядро")).toContainText("В команде пока никого");
  await expect(teamOf(page, "Вера Полякова")).toBeFocused();

  await teamOf(page, "Вера Полякова").selectOption({ label: NOBODY });
  await expect(personIn(noTeam(page), "Вера Полякова")).toBeVisible();
  await expect(team(page, PLATFORM)).toContainText("5 человек");

  await page.reload();
  await expect(personIn(noTeam(page), "Вера Полякова")).toBeVisible();
  await deleteTeam(page, "Ядро");
  await page.goto("/admin/journal");
  await ready(page);
  const journal = page.locator(".ad-log");
  await expect(journal).toContainText("команда «Ядро» → «Платформа»");
  await expect(journal).toContainText("команда «Платформа» → «—»");
  await page.goto("/admin/teams");
  await deletePerson(page, "Вера Полякова");
});

test("the button above makes a person without a team, and the last block goes with the last of them", async ({
  page,
}) => {
  await openTeams(page);
  await page.getByRole("button", { name: "+ Новый человек" }).click();
  await page.getByRole("button", { name: "Создать человека" }).click();
  await expect(page.getByText("Введите имя", { exact: true })).toBeVisible();
  await page.getByLabel("Имя").fill("Глеб Осин");
  await page.getByRole("button", { name: "Создать человека" }).click();
  await expect(personIn(noTeam(page), "Глеб Осин")).toBeInViewport();
  await deletePerson(page, "Глеб Осин");

  await page.goto("/admin/teams");
  await createTeam(page, "Склад");
  await page.getByRole("button", { name: "+ Добавить человека: Склад" }).click();
  await team(page, "Склад").getByRole("button", { name: FREE, exact: true }).click();
  await expect(personIn(team(page, "Склад"), FREE)).toBeVisible();
  await expect(noTeam(page)).toHaveCount(0);
  await deleteTeam(page, "Склад");
  await expect(personIn(noTeam(page), FREE)).toBeVisible();
});

test("the lead changes in the head of the team, and the lead has no choice of a team", async ({
  page,
}) => {
  await openTeams(page);
  const platform = team(page, PLATFORM);
  const lead = page.getByRole("combobox", { name: `Лид команды: ${PLATFORM}` });
  await expect(teamOf(page, LEAD)).toHaveCount(0);
  await expect(platform.getByText("Чтобы перевести, сначала смените лида")).toHaveCount(1);
  await lead.selectOption({ label: "Мария Снегова" });
  await expect(teamOf(page, LEAD)).toBeVisible();
  await expect(teamOf(page, "Мария Снегова")).toHaveCount(0);
  // Put the old lead back: later specs sign in as him.
  await lead.selectOption({ label: LEAD });
  await expect(teamOf(page, LEAD)).toHaveCount(0);
  await expect(teamOf(page, "Мария Снегова")).toBeVisible();
  await expect(platform).toContainText("5 человек");
});

test("the forms stop an empty and a taken name, and the new name stays after a reload", async ({
  page,
}) => {
  await openTeams(page);
  await page.getByRole("button", { name: "+ Новая команда" }).click();
  const submit = page.getByRole("button", { name: "Создать команду" });
  await submit.click();
  await expect(page.getByText("Введите название команды", { exact: true })).toBeVisible();
  await page.getByLabel("Название").fill(PLATFORM);
  await submit.click();
  await expect(page.getByText("Такая команда уже есть", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Отмена" }).click();
  await expect(page.getByRole("button", { name: "+ Новая команда" })).toBeFocused();

  await createTeam(page, "Черновая");
  await page.getByRole("button", { name: "Переименовать: Черновая" }).click();
  const name = page.getByLabel("Новое название");
  await name.fill(PLATFORM);
  await name.press("Enter");
  await expect(page.getByText("Такая команда уже есть", { exact: true })).toBeVisible();
  await name.fill("Чистовая");
  await name.press("Enter");
  await expect(team(page, "Чистовая")).toBeVisible();
  await page.reload();
  await expect(team(page, "Чистовая")).toBeVisible();
  await deleteTeam(page, "Чистовая");
});

test("the keyboard alone opens the list of free people and folds it back", async ({ page }) => {
  await openTeams(page);
  const add = page.getByRole("button", { name: `+ Добавить человека: ${PLATFORM}` });
  await add.focus();
  await page.keyboard.press("Enter");
  await expect(add).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  const list = page.getByRole("group", { name: `Кого добавить: ${PLATFORM}` });
  await expect(list.getByRole("button", { name: FREE, exact: true })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(list).toHaveCount(0);
  await expect(add).toBeFocused();
});

test("nothing is dragged any more, and the old address of a team leads to the list", async ({
  page,
}) => {
  await openTeams(page);
  await expect(page.locator("[draggable=true]")).toHaveCount(0);
  await expect(page.getByText(/перетащ/iu)).toHaveCount(0);
  await page.goto("/admin/teams/any-old-team");
  await expect(page).toHaveURL(/\/admin\/teams$/u);
  await expect(team(page, PLATFORM)).toBeVisible();
});

test("a team the viewer leads takes in nobody the server would refuse, and the list says why", async ({
  page,
}) => {
  await openTeams(page);
  const closed = teamOf(page, "Мария Снегова").getByRole("option", { name: /^Сервисы/u });
  await expect(closed).toHaveText("Сервисы (вы лид этой команды)");
  await expect(closed).toBeDisabled();
  await page.getByRole("button", { name: "+ Добавить человека: Сервисы" }).click();
  const list = page.getByRole("group", { name: "Кого добавить: Сервисы" });
  await expect(
    list.getByRole("button", { name: `${FREE} (вы лид этой команды)`, exact: true }),
  ).toBeDisabled();
  await expect(list.getByRole("button", { name: "Новый человек", exact: true })).toBeEnabled();
  // The same person is free to join a team of somebody else.
  await expect(teamOf(page, FREE).getByRole("option", { name: PLATFORM })).toBeEnabled();
});

test("a move waits for fresh data and is not sent twice", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/trpc/movePerson*", async (route) => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.continue();
  });
  await openTeams(page);
  await teamOf(page, FREE).selectOption({ label: PLATFORM });
  await expect(teamOf(page, FREE)).toBeDisabled();
  await expect(page.getByRole("button", { name: "+ Новая команда" })).toBeDisabled();
  await expect(personIn(team(page, PLATFORM), FREE)).toBeVisible();
  expect(calls).toBe(1);
  await teamOf(page, FREE).selectOption({ label: NOBODY });
  await expect(personIn(noTeam(page), FREE)).toBeVisible();
});

async function smallTargets(page: Page): Promise<string[]> {
  return page.locator("main a, main button, main input, main select").evaluateAll((elements) =>
    elements
      .filter((element) => {
        const { width, height } = element.getBoundingClientRect();
        return width < 43.5 || height < 43.5;
      })
      .map((element) => `${element.tagName}:${element.textContent.slice(0, 30)}`),
  );
}

async function capture(page: Page, name: string): Promise<void> {
  expect.soft(await horizontalOverflow(page), `${name} is wider than the screen`).toBe(0);
  expect.soft(await outsideOfCards(page), `${name} sticks out of a card`).toEqual([]);
  expect
    .soft(await page.locator("main").evaluateAll(tornWords), `${name} tears a word`)
    .toEqual([]);
  if (page.viewportSize()?.width === 360) {
    expect.soft(await smallTargets(page), `${name} has a small tap area`).toEqual([]);
  }
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true, animations: "disabled" });
}

for (const { name, width, text } of SCREENS) {
  test(`the teams and each of their forms fit ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openTeams(page);
    await page.addStyleTag({ content: `html { font-size: ${String(text)}% }` });
    await capture(page, `teams-${name}`);
    await page.getByRole("button", { name: "+ Новый человек" }).click();
    await capture(page, `teams-new-person-${name}`);
    await page.getByRole("button", { name: "Отмена" }).click();
    await page.getByRole("button", { name: "+ Новая команда" }).click();
    await capture(page, `teams-new-team-${name}`);
    await page.getByRole("button", { name: "Отмена" }).click();
    await page.getByRole("button", { name: `Переименовать: ${PLATFORM}` }).click();
    await capture(page, `teams-rename-${name}`);
    await page.getByRole("button", { name: `Удалить: ${PLATFORM}` }).click();
    await capture(page, `teams-delete-${name}`);
    await page.getByRole("button", { name: `+ Добавить человека: ${PLATFORM}` }).click();
    await capture(page, `teams-add-${name}`);
    await page.getByRole("button", { name: "Новый человек", exact: true }).click();
    await capture(page, `teams-add-new-${name}`);
  });
}
