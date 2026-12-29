import { expect, type Page, test } from "@playwright/test";

import { horizontalOverflow } from "./geometry.fixtures.ts";
import { journalOf, loseReply, openCard, ready, signInAs } from "./steps.fixtures.ts";

const ADMIN = "Нина Полевая";
const PERSON = "Анна Берёзова";
const GIVE = `${PERSON} станет администратором?`;
const TAKE = `${PERSON} перестанет быть администратором?`;
const NOT_ADMIN = "Это доступно только администратору";
const PEOPLE = /\/admin\/people$/u;

function fieldOf(page: Page) {
  return page.getByLabel("Администратор", { exact: true });
}

async function answer(page: Page, question: string, button: string): Promise<void> {
  const box = page.getByRole("group", { name: question });
  await expect(box).toBeInViewport();
  await box.getByRole("button", { name: button }).click();
}

async function open(page: Page): Promise<void> {
  await openCard(page, PERSON);
  await ready(page);
}

/**
The scenarios share one base: whatever a failed one has left is put back before the next.
*/
async function takeBack(page: Page): Promise<void> {
  await open(page);
  if ((await fieldOf(page).inputValue()) === "no") return;
  await fieldOf(page).selectOption({ label: "нет" });
  await answer(page, TAKE, "Снять права");
  await expect(page.getByRole("group", { name: TAKE })).toHaveCount(0);
  await expect(fieldOf(page)).toBeEnabled();
}

test.beforeEach(async ({ page }) => {
  await signInAs(page, ADMIN);
  await takeBack(page);
});

test.afterEach(async ({ page }) => {
  await page.unrouteAll();
  await takeBack(page);
});

for (const width of [1440, 360]) {
  test(`the rights are given and taken apart from the save at ${String(width)} px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 800 });
    const name = page.getByLabel("Имя", { exact: true });
    await name.fill("Анна Черновая");
    await fieldOf(page).selectOption({ label: "да" });
    await expect(page.getByRole("group", { name: GIVE })).toContainText("Сможет видеть и менять");
    expect(await horizontalOverflow(page)).toBe(0);
    await page.screenshot({ path: info.outputPath("question.png"), fullPage: true });
    await answer(page, GIVE, "Отмена");
    await expect(fieldOf(page)).toHaveValue("no");
    await fieldOf(page).selectOption({ label: "да" });
    await answer(page, GIVE, "Дать права");
    await expect(page.getByRole("group", { name: GIVE })).toHaveCount(0);
    await expect(fieldOf(page)).toBeEnabled();
    await expect(page.getByText("Права администратора даны")).toBeInViewport();
    // The typed name neither goes with the rights nor is lost.
    await expect(name).toHaveValue("Анна Черновая");
    await name.fill(PERSON);
    await page.goto("/admin/people");
    const row = page.locator(".pl-row", { hasText: PERSON });
    await expect(row.locator(".person .sub")).toHaveText(/^Администратор/u);
    await open(page);
    await expect(fieldOf(page)).toHaveValue("yes");
    await page.getByRole("button", { name: "Убрать из матрицы" }).click();
    const removal = page.getByRole("group", { name: `${PERSON} уйдёт из матрицы?` });
    await expect(removal).toContainText("Права администратора снимутся");
    await removal.getByRole("button", { name: "Отмена" }).click();
    await fieldOf(page).selectOption({ label: "нет" });
    await expect(page.getByRole("group", { name: TAKE })).toContainText("Закроются разделы");
    await answer(page, TAKE, "Снять права");
    await expect(page.getByRole("group", { name: TAKE })).toHaveCount(0);
    await expect(fieldOf(page)).toHaveValue("no");
    await expect(page.getByText("Права администратора сняты")).toBeInViewport();
  });
}

test("a lost reply is repeated in the question and leaves one line in the journal", async ({
  page,
}) => {
  const lines = async (): Promise<number> => {
    const found = await journalOf(page, "права администратора «нет» → «да»", PERSON);
    const count = await found.count();
    await found.page().close();
    return count;
  };
  const before = await lines();
  await loseReply(page, "setAdmin");
  await fieldOf(page).selectOption({ label: "да" });
  await answer(page, GIVE, "Дать права");
  const question = page.getByRole("group", { name: GIVE });
  await expect(question.getByRole("alert")).toContainText("Нет связи с сервером");
  await answer(page, GIVE, "Дать права");
  await expect(question).toHaveCount(0);
  await expect(fieldOf(page)).toHaveValue("yes");
  expect(await lines()).toBe(before + 1);
});

test("the refusal about the last administrator stands in the question", async ({ page }) => {
  const message = "После этого в Матрицу не войдёт ни один администратор.";
  await page.route("**/api/trpc/setAdmin*", (route) =>
    route.fulfill({
      status: 403,
      json: { error: { code: -32_003, message, data: { httpStatus: 403 } } },
    }),
  );
  await fieldOf(page).selectOption({ label: "да" });
  await answer(page, GIVE, "Дать права");
  const question = page.getByRole("group", { name: GIVE });
  await expect(question.getByRole("alert")).toContainText(message);
  await answer(page, GIVE, "Отмена");
  await expect(fieldOf(page)).toHaveValue("no");
});

test("whoever has lost the rights is refused at the next step", async ({ page, browser }) => {
  await fieldOf(page).selectOption({ label: "да" });
  await answer(page, GIVE, "Дать права");
  await expect(page.getByRole("group", { name: GIVE })).toHaveCount(0);
  await expect(fieldOf(page)).toBeEnabled();
  const context = await browser.newContext();
  const other = await context.newPage();
  await signInAs(other, PERSON);
  await openCard(other, "Мария Снегова");
  await ready(other);
  await takeBack(page);
  await other.getByLabel("Обращение").selectOption("male");
  await other.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(other.getByRole("main").getByRole("alert")).toContainText(NOT_ADMIN);
  await expect(other).not.toHaveURL(PEOPLE);
  await context.close();
});

test("the own card has no such field and says who changes the rights", async ({ page }) => {
  await page.goto("/admin/person/nina-polevaya");
  await ready(page);
  await expect(page.getByRole("heading", { level: 1, name: ADMIN })).toBeVisible();
  await expect(fieldOf(page)).toHaveCount(0);
  await expect(page.getByRole("main")).toContainText(
    "Свои права администратора меняет другой администратор",
  );
});
