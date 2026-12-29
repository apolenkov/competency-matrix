/**
The own skills of a person: the sheet never touches them, the lead never hears of them, and an
administrator makes one of them common. Every scenario takes away what it has added.
*/
import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";

import {
  DESKTOP,
  horizontalOverflow,
  LARGE_PHONE_TEXT,
  PHONE,
  tornWords,
} from "./geometry.fixtures.ts";
import { add, block, fillNew, mark, openOwn, remove, row, save } from "./own-skills.fixtures.ts";
import { libraryCounts } from "./role-counts.fixtures.ts";
import {
  fillHead,
  openAllTopics,
  openRating,
  pathOf,
  ready,
  recordAnswers,
  signInAs,
  withRatingRefresh,
} from "./steps.fixtures.ts";

const ADMIN = "Нина Полевая";
const LEAD = "Виктор Озеров";
const FILLING = "Денис Полянский";
const SENT = "Игорь Лугов";
const SHOTS = new URL("../../.artifacts/own-skills", import.meta.url).pathname;

test("a person adds, changes, removes and brings back an own skill", async ({ page }) => {
  await signInAs(page, FILLING);
  await openOwn(page);
  const count = await page.locator(".shead .cnt").innerText();
  await add(page, "Ремонт станков", "2");
  await expect(page.locator(".rating-guide")).toHaveCount(1);
  await expect(mark(row(page, "Ремонт станков"), "2")).toHaveAttribute("title", "Без помощи");

  // The refusal is one phrase: the reason of the server, and the draft stays open.
  await fillNew(page, " ремонт  СТАНКОВ ", "1");
  await save(page);
  await expect(block(page).getByRole("alert")).toHaveText("У вас уже есть навык с таким названием");
  await expect(block(page).getByLabel("Название")).toBeEditable();
  await block(page).getByRole("button", { name: "Отмена" }).click();

  await row(page, "Ремонт станков").getByRole("button", { name: "Изменить" }).click();
  await block(page).getByLabel("Название").fill(" ");
  await expect(block(page).getByText("Введите название навыка", { exact: true })).toBeVisible();
  await block(page).getByLabel("Название").fill("Наладка станков");
  await mark(block(page).locator(".personal-edit"), "3").click();
  await save(page);
  await expect(mark(row(page, "Наладка станков"), "3")).toHaveAttribute("aria-pressed", "true");
  await expect(row(page, "Ремонт станков")).toHaveCount(0);

  await remove(page, "Наладка станков");
  await block(page).getByRole("button", { name: "Отменить удаление" }).click();
  await expect(row(page, "Наладка станков")).toBeVisible();
  await page.reload();
  await ready(page);
  await expect(mark(row(page, "Наладка станков"), "3")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".shead .cnt")).toHaveText(count);
  await remove(page, "Наладка станков");
});

test("a skill removed in another window is saved anew by the second press", async ({ page }) => {
  const name = "Резьба по дереву";
  await signInAs(page, FILLING);
  await openOwn(page);
  await page.setViewportSize({ width: 360, height: 640 });
  const others = ["Лепка", "Вышивка", "Плетение", "Ковка", "Чеканка"];
  for (const other of others) await add(page, other, "1");
  await add(page, name, "2");
  await row(page, name).getByRole("button", { name: "Изменить" }).click();
  await block(page).getByLabel("Пояснение").fill("Мебель и панно");
  const form = block(page).locator(".personal-edit");
  await form.evaluate((node) => {
    node.classList.add("before-refusal");
  });
  const second = await page.context().newPage();
  await openOwn(second);
  await remove(second, name);
  await second.close();

  await save(page);
  const told = form.getByRole("alert");
  await expect(told).toHaveText(
    "Такого навыка уже нет. Нажмите «Сохранить» ещё раз, он запишется новым",
  );
  // The fresh rows have come: the form has left the place of the row and keeps what was written.
  await expect(form).not.toHaveClass(/before-refusal/u);
  await expect(block(page).getByRole("alert")).toHaveCount(1);
  // The form now stands above all the rows: it is brought into sight with its words and its button.
  await expect(told).toBeInViewport({ ratio: 1 });
  await expect(form.getByRole("button", { name: "Сохранить" })).toBeInViewport({ ratio: 1 });
  await save(page);
  await expect(form).toHaveCount(0);
  await expect(row(page, name)).toContainText("Мебель и панно");
  await expect(mark(row(page, name), "2")).toHaveAttribute("aria-pressed", "true");
  for (const own of [...others, name]) await remove(page, own);
});

test("a skill being written outlives a sheet save and a visit to its history", async ({ page }) => {
  await signInAs(page, "Ольга Ключева");
  await openOwn(page);
  await openAllTopics(page);
  const radio = page.locator('.sk1.done [role="radio"][aria-checked="false"]').first();
  await fillNew(page, "Черновик", "2");
  const expectDraft = async (): Promise<void> => {
    await expect(block(page).getByLabel("Название")).toHaveValue("Черновик");
    await expect(mark(block(page).locator(".personal-edit"), "2")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  };
  await withRatingRefresh(page, () => radio.click());
  await expectDraft();
  await page.locator(".sfoot").getByRole("link", { name: "История" }).click();
  await expect(page.locator("#sheet-history")).toHaveAttribute("open", "");
  await expectDraft();
});

/**
What the sheet must leave alone: the name of the own skill and its lit button.
*/
async function expectUntouched(page: Page, name: string): Promise<void> {
  await expect(mark(row(page, name), "2")).toHaveAttribute("aria-pressed", "true");
  await expect(block(page).locator('.k[aria-pressed="true"]')).toHaveCount(1);
}

async function pressSheet(page: Page, name: string): Promise<void> {
  const done = page.locator(".sk1.done");
  const blank = page.locator(".sk1:not(.done)").first();
  const before = await done.count();
  await blank.getByRole("radio").first().focus();
  await page.keyboard.press("3");
  await expect(done).toHaveCount(before + 1);
  await expectUntouched(page, name);
  await fillHead(page.locator(".row.all"), 1);
  // The mass answer of the sheet reaches the skills of the role alone.
  await expect(page.locator(".sheet .sk1:not(.done, .opt)")).toHaveCount(0);
  await expectUntouched(page, name);
  const total = libraryCounts().needed;
  await expect(page.locator(".shead .cnt")).toHaveText(`${String(total)} из ${String(total)}`);
  await page.getByRole("button", { name: "Очистить всё" }).click();
  await page.getByRole("button", { name: "Очистить", exact: true }).click();
  await expect(done).toHaveCount(0);
  await expect(page.locator(".shead .cnt")).toHaveText(`0 из ${String(total)}`);
  await expectUntouched(page, name);
}

test("the keys, the mass marks and the clearing of the sheet pass the own skills by", async ({
  page,
}) => {
  const name = "Сборка мебели";
  await signInAs(page, FILLING);
  await openOwn(page);
  await openAllTopics(page);
  await add(page, name, "2");
  const count = page.locator(".shead .cnt");
  const before = await count.innerText();

  // The other way round: a digit pressed in the block rates nothing in the sheet.
  await mark(row(page, name), "2").focus();
  await page.keyboard.press("1");
  await page.keyboard.press("Shift+Digit3");
  await expect(count).toHaveText(before);
  await expectUntouched(page, name);

  // The marks stay in this window: the training sheet is shared with the other scenarios.
  await page.context().setOffline(true);
  await pressSheet(page, name);
  const context = page.context();
  await page.close();
  await context.setOffline(false);

  const fresh = await context.newPage();
  await openOwn(fresh);
  await expect(fresh.locator(".shead .cnt")).toHaveText(before);
  await expectUntouched(fresh, name);
  await remove(fresh, name);
});

async function expectLeadBlind(page: Page, name: string): Promise<void> {
  await page.context().clearCookies();
  // The page of the previous person is gone before the recording starts.
  await page.goto("/sign-in");
  const answers = recordAnswers(page);
  await signInAs(page, LEAD);
  await openRating(page, SENT);
  await expect(block(page)).toHaveCount(0);
  await page.goto("/group/person/igor-lugov");
  await ready(page);
  await page.goto("/my/journal");
  await ready(page);
  await openOwn(page);
  await expect(row(page, name)).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  const received = await answers();
  expect(received).toContain(SENT);
  expect(received).not.toContain(name);
}

/**
Takes the skill out of the catalogue again and tells that the first role had it.
*/
async function dropCommon(page: Page, topic: string, name: string): Promise<void> {
  await page.locator(".rl-table .rl-open").first().click();
  await expect(page).toHaveURL(/\/admin\/roles\/[^/]+$/u);
  await ready(page);
  await page.locator(".rl-tphead", { has: page.getByText(topic, { exact: true }) }).click();
  await expect(
    page
      .getByRole("group", { name: `Нужная оценка: ${name}` })
      .getByRole("button", { name: "2", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: `Удалить навык «${name}»` }).click();
  await page.locator(".cfm").getByRole("button", { name: "Удалить" }).click();
  await expect(page.getByRole("group", { name: `Нужная оценка: ${name}` })).toHaveCount(0);
}

/**
The author adds an explanation in their own window while the queue is open.
*/
async function explainMeanwhile(browser: Browser, name: string, about: string): Promise<void> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInAs(page, SENT);
  await openOwn(page);
  await expect(page.locator(".rating-guide")).toHaveCount(1);
  await row(page, name).getByRole("button", { name: "Изменить" }).click();
  await block(page).getByLabel("Пояснение").fill(about);
  await save(page);
  await expect(row(page, name)).toContainText(about);
  await context.close();
}

test("a skill changed after the sending reaches the administrator, not the lead", async ({
  browser,
  page,
}) => {
  const name = "Пайка плат";
  await signInAs(page, SENT);
  await openOwn(page);
  await expect(page.getByText(/Изменения сохраняются автоматически/u)).toBeVisible();
  await add(page, name, "1");
  await mark(row(page, name), "3").click();
  await expect(mark(row(page, name), "3")).toHaveAttribute("aria-pressed", "true");
  await expectLeadBlind(page, name);

  await switchTo(page, ADMIN);
  await page.goto("/admin/roles");
  await ready(page);
  const queue = block(page);
  await expect(queue.getByRole("heading", { name: "Предложили сотрудники" })).toBeVisible();
  await expect(queue).toContainText(name);
  await expect(queue).toContainText(SENT);
  await expect(queue).not.toContainText("Похожих навыков");
  const confirm = queue.getByRole("button", { name: "Сделать общим" });
  await confirm.click();
  await expect(confirm).toBeDisabled();
  await expect(queue.getByText("Выберите тему и роль", { exact: true })).toBeVisible();
  const topic = queue.getByLabel("Тема");
  await topic.selectOption({ index: 1 });
  const chosen = await topic.locator("option").nth(1).innerText();
  await queue.getByRole("checkbox").first().check();
  await expect(queue.getByText("Выберите нужную оценку", { exact: true })).toBeVisible();
  const needs = queue.getByRole("group", { name: "Нужная оценка" }).getByRole("button");
  await expect(needs).toHaveText(["1", "2", "3"]);
  await needs.nth(1).click();
  // The words have changed under the open form: it stays, shows the new ones and asks to look again.
  await explainMeanwhile(browser, name, "Ручной монтаж");
  await expect(queue).not.toContainText("Ручной монтаж");
  await confirm.click();
  await expect(queue.getByRole("alert")).toHaveText("Сотрудник изменил навык, проверьте ещё раз");
  await expect(queue).toContainText("Ручной монтаж");
  await confirm.click();
  await expect(queue).not.toContainText(name);
  await dropCommon(page, chosen, name);

  await switchTo(page, SENT);
  await openOwn(page);
  await remove(page, name);
});

/**
A box of a role is pressed by its whole label, so the label is measured in its place.
*/
function smallTargets(page: Page): Promise<string[]> {
  const targets = "button, select, label.personal-role, input:not([type=checkbox])";
  return page
    .locator(".personal")
    .locator(targets)
    .evaluateAll((parts) =>
      parts
        .filter((part) => {
          const { width, height } = part.getBoundingClientRect();
          return Math.min(width, height) < 44;
        })
        .map((part) => `${part.tagName}:${part.textContent}`),
    );
}

interface Edges {
  readonly left: number;
  readonly width: number;
}

function edges(parts: Locator): Promise<Edges[]> {
  return parts.evaluateAll((elements) =>
    elements.map((element) => {
      const { left, width } = element.getBoundingClientRect();
      return { left, width };
    }),
  );
}

function isApart(one: Edges, other: Edges | undefined): boolean {
  return (
    other === undefined ||
    Math.abs(one.left - other.left) > 1 ||
    Math.abs(one.width - other.width) > 1
  );
}

/**
The own skills are as wide as the sheet over them, and every mark stands in a column of the sheet.
*/
async function checkColumns(page: Page): Promise<void> {
  const [sheet] = await edges(page.locator(".sheet"));
  const own = await edges(block(page).locator(".personal"));
  expect.soft(own.filter((box) => isApart(box, sheet))).toEqual([]);
  const columns = await edges(page.locator(".sk1").first().locator(".k"));
  const marks = await edges(block(page).locator(".row .k"));
  expect.soft(marks.length).toBeGreaterThanOrEqual(columns.length);
  expect.soft(marks.filter((box, index) => isApart(box, columns[index % 4]))).toEqual([]);
}

async function checkBlock(page: Page, name: string): Promise<void> {
  expect.soft(await horizontalOverflow(page), `${name} is wider than the screen`).toBe(0);
  if (name.startsWith("sheet")) await checkColumns(page);
  const [card] = await edges(page.locator(".personal"));
  const names = await edges(page.locator(".personal .personal-name"));
  const pressed = names.filter(({ left }) => left - (card?.left ?? 0) < 12);
  expect.soft(pressed, `${name} has a name pressed to the edge`).toEqual([]);
  const outside = await page.locator(".personal *").evaluateAll((parts) =>
    parts
      // The options of a closed list have no box at all.
      .filter((part) => part.getClientRects().length > 0)
      .filter((part) => {
        const box = part.getBoundingClientRect();
        const edge = part.closest(".personal")?.getBoundingClientRect();
        return edge !== undefined && (box.right > edge.right + 1 || box.left < edge.left - 1);
      })
      .map((part) => [part.tagName, part.getAttribute("class")].join(".")),
  );
  expect.soft(outside, `${name} sticks out of the block`).toEqual([]);
  const words = await page.locator(".personal").evaluateAll(tornWords);
  expect.soft(words, `${name} has a word torn in two`).toEqual([]);
  if (page.viewportSize()?.width === 360) {
    expect.soft(await smallTargets(page), `${name} has a small tap area`).toEqual([]);
  }
}

async function capture(page: Page, name: string): Promise<void> {
  await block(page).evaluate((element) => {
    element.scrollIntoView({ block: "center" });
  });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" });
}

/**
Shows the open screen at every width and leaves it as a new visit finds it.
*/
async function checkWidths(page: Page, name: string, open: () => Promise<void>): Promise<void> {
  const path = pathOf(page);
  for (const { name: size, width, text } of [DESKTOP, PHONE, LARGE_PHONE_TEXT]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(path);
    await ready(page);
    await page.addStyleTag({ content: `html { font-size: ${String(text)}% }` });
    await checkBlock(page, `${name}-${size}`);
    await capture(page, `${name}-${size}`);
    await open();
    await checkBlock(page, `${name}-open-${size}`);
    await capture(page, `${name}-open-${size}`);
  }
}

test("the own skills and the queue fit every width", async ({ page }) => {
  const name = "Настройка оборудования для испытаний на производстве";
  await signInAs(page, FILLING);
  await openOwn(page);
  await add(page, name, "2");
  const openEditor = () => row(page, name).getByRole("button", { name: "Изменить" }).click();
  await checkWidths(page, "sheet", openEditor);
  await switchTo(page, ADMIN);
  await page.goto("/admin/roles");
  await ready(page);
  const openForm = () => block(page).getByRole("button", { name: "Сделать общим" }).click();
  await checkWidths(page, "queue", openForm);
  await switchTo(page, FILLING);
  await openOwn(page);
  await remove(page, name);
});

async function switchTo(page: Page, name: string): Promise<void> {
  await page.context().clearCookies();
  await signInAs(page, name);
}
