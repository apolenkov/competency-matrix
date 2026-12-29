import { expect, type Page, test } from "@playwright/test";

import { loseReply, openCard, ready, signInAs } from "./steps.fixtures.ts";

const ADMIN = "Нина Полевая";
const PERSON = "Ольга Ключева";

async function pickLead(page: Page) {
  const employee = "Денис Полянский";
  const mode = page.getByLabel("Как оценивать");
  const reviewer = page.getByLabel("Проверяющий этого человека в текущей оценке");
  const save = page.getByRole("button", { name: "Сохранить", exact: true });
  const list = /\/admin\/people$/u;
  await signInAs(page, ADMIN);
  await openCard(page, employee);
  await mode.selectOption("SELF");
  await save.click();
  await expect(page).toHaveURL(list);
  await openCard(page, employee);
  await mode.selectOption("LEAD");
  await reviewer.selectOption({ label: PERSON });
  return { employee, mode, reviewer, save, list };
}

test("a refused reviewer lets the same form go back to self alone", async ({ page }) => {
  const { employee, mode, save, list } = await pickLead(page);
  const message = "Проверяющий недоступен";
  await page.route(
    "**/api/trpc/assignReviewer*",
    (route) =>
      route.fulfill({
        status: 403,
        json: { error: { code: -32_003, message, data: { httpStatus: 403 } } },
      }),
    { times: 1 },
  );
  await save.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(message);
  await mode.selectOption("SELF");
  await save.click();
  await expect(page).toHaveURL(list);
  await openCard(page, employee);
  await expect(mode).toHaveValue("SELF");
  await mode.selectOption("LEAD");
  await save.click();
  await expect(page).toHaveURL(list);
});

for (const retry of ["unchanged", "renamed"]) {
  test(`save the ${retry} card after losing both replies`, async ({ page }) => {
    const { employee, reviewer, save, list } = await pickLead(page);
    const name = page.getByLabel("Имя", { exact: true });
    const next = retry === "renamed" ? "Денис Черновой" : employee;
    const attempts = [
      ["savePerson", "Денис Учебный"],
      ["assignReviewer", next],
    ] as const;
    for (const [request, typed] of attempts) {
      await loseReply(page, request);
      await save.click();
      await expect(page.getByRole("main").getByRole("alert")).toContainText("Нет связи с сервером");
      await expect(save).toBeEnabled();
      if (retry === "renamed") await name.fill(typed);
    }
    await save.click();
    await expect(page).toHaveURL(list);
    await openCard(page, next);
    await expect(reviewer).toHaveValue("olga-klyucheva");
    await name.fill(employee);
    await reviewer.selectOption({ label: "Виктор Озеров" });
    await save.click();
    await expect(page).toHaveURL(list);
  });
}

test("the card asks who rates the person, and the list shows both ratings", async ({ page }) => {
  await signInAs(page, ADMIN);
  await openCard(page, PERSON);
  const mode = page.getByLabel("Как оценивать");
  const reviewer = page.getByLabel("Проверяющий этого человека в текущей оценке");
  await expect(mode).toHaveValue("LEAD");
  await expect(reviewer).toBeVisible();
  await mode.selectOption({ label: "Только самооценка, лид не нужен" });
  await expect(reviewer).toHaveCount(0);
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/people$/u);
  await page.getByRole("button", { name: `Роли: ${PERSON}` }).click();
  const sides = page.locator(".pl-side");
  await expect(sides.first()).toContainText("Самооценка");
  await expect(sides.last()).toContainText("Оценка лида");
  await expect(sides.last()).toContainText("не нужна");
  await openCard(page, PERSON);
  await mode.selectOption({ label: "Самооценка и оценка лида" });
  // The administrator leads this team, so the former reviewer is named by hand.
  await reviewer.selectOption({ label: "Виктор Озеров" });
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/people$/u);
});

test("a card refreshed under a form does not bring the old mode back", async ({
  page,
  browser,
}) => {
  const context = await browser.newContext();
  const other = await context.newPage();
  const mode = page.getByLabel("Как оценивать");
  const save = async (screen: Page): Promise<void> => {
    await screen.getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(screen).toHaveURL(/\/admin\/people$/u);
  };
  await signInAs(page, ADMIN);
  await openCard(page, PERSON);
  await mode.selectOption("ADMIN");
  await save(page);
  await signInAs(other, ADMIN);
  await openCard(other, PERSON);
  await ready(other);
  await expect(other.getByLabel("Как оценивать")).toHaveValue("ADMIN");
  await openCard(page, PERSON);
  await mode.selectOption("SELF");
  await save(page);
  // The link draws the card again with fresh data while the form stays open.
  const [fresh] = await Promise.all([
    other.waitForResponse((reply) =>
      (reply.headers()["content-type"] ?? "").startsWith("text/x-component"),
    ),
    other.getByRole("button", { name: "Ссылка для входа" }).click(),
  ]);
  expect(await fresh.finished()).toBeNull();
  await expect(other.locator(".pf-address")).toBeVisible();
  await other.getByLabel("Обращение").selectOption("male");
  await save(other);
  await openCard(page, PERSON);
  await expect(mode).toHaveValue("SELF");
  await mode.selectOption("LEAD");
  await page
    .getByLabel("Проверяющий этого человека в текущей оценке")
    .selectOption({ label: "Виктор Озеров" });
  await page.getByLabel("Обращение").selectOption("female");
  await save(page);
  await context.close();
});

test("the skills of a topic are changed right in the list of the topics", async ({ page }) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/roles");
  await ready(page);
  const open = page.getByRole("button", { name: /^Навыки темы/u }).first();
  await open.click();
  await expect(open).toHaveAttribute("aria-expanded", "true");
  const edit = page.getByRole("button", { name: /^Изменить навык/u }).first();
  await edit.click();
  const about = page.getByLabel("Пояснение");
  const before = await about.inputValue();
  await about.fill("Проверочное пояснение");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.locator(".rl-nm small", { hasText: "Проверочное пояснение" })).toBeVisible();
  await edit.click();
  await about.fill(before);
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.locator(".rl-nm small", { hasText: "Проверочное пояснение" })).toHaveCount(0);
});
