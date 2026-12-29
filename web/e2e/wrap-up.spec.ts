// An assessment has no due date and no fields. The last scenarios sum up the results of the shared
// database and rate in the new assessment, so this file keeps the last name in the folder: the scenarios before it need the open one.
import { expect, type Locator, type Page, test } from "@playwright/test";

import { PERSON_HEADER } from "../contract/sheet.ts";
import { horizontalOverflow, outsideOfCards, tornWords } from "./geometry.fixtures.ts";
import { libraryCounts } from "./role-counts.fixtures.ts";
import {
  answerAndSend,
  fillRequired,
  openAllTopics,
  openAnalysis,
  openRating,
  ready,
  signInAs,
} from "./steps.fixtures.ts";

const ADMIN = "Нина Полевая";
const LEAD = "Виктор Озеров";
const FILLING = "Денис Полянский";
const SENT = "Ольга Ключева";
/**
Has an issued result with the talk open.
*/
const TALKED = { id: "anna-berezova", name: "Анна Берёзова" };
const EXAMPLE = "Провела разбор сбоя с командой";
const PROMISE = "Балл появится";
const SHOTS = new URL("../../.artifacts/no-deadlines", import.meta.url).pathname;
const SIZES = [
  { width: 1440, size: 100 },
  { width: 360, size: 100 },
  { width: 360, size: 160 },
];

const MONTHS = "января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря";
const TERM = /(?<!\p{L})срока?(?!\p{L})/iu;
const END_DATE = new RegExp(`до [0-9]{1,2} (?:${MONTHS})`, "iu");
const PERIOD = /период/iu;

/**
Everything the screen holds, the folded parts and the hints of the controls included.
*/
async function wordsOf(page: Page): Promise<string> {
  await ready(page);
  const texts = await page.locator(".band, main").allTextContents();
  const hints = await page
    .locator("[title], [aria-label], [placeholder]")
    .evaluateAll((elements) =>
      elements.flatMap((element) =>
        ["title", "aria-label", "placeholder"].map((name) => element.getAttribute(name) ?? ""),
      ),
    );
  return [...texts, ...hints].join("\n");
}

async function expectNoDeadline(page: Page, screen: string): Promise<void> {
  const words = await wordsOf(page);
  expect.soft(words, screen).not.toMatch(TERM);
  expect.soft(words, screen).not.toMatch(END_DATE);
  expect.soft(words, screen).not.toMatch(PERIOD);
}

async function visit(page: Page, addresses: readonly string[]): Promise<void> {
  for (const address of addresses) {
    await page.goto(address);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoDeadline(page, address);
  }
}

async function switchTo(page: Page, name: string): Promise<void> {
  await page.context().clearCookies();
  await signInAs(page, name);
}

const OWN = ["/my/rating", "/my/card", "/my/journal"];

test("no employee meets the word «срок» or an end date", async ({ page }) => {
  for (const name of [FILLING, SENT, "Анна Берёзова"]) {
    await switchTo(page, name);
    await visit(page, OWN);
  }
});

test("no lead meets the word «срок» or an end date", async ({ page }) => {
  await signInAs(page, LEAD);
  await visit(page, [...OWN, "/group"]);
  await openRating(page, "Мария Снегова");
  await expectNoDeadline(page, "the sheet of the lead");
});

test("no administrator meets the word «срок» or an end date", async ({ page }) => {
  await signInAs(page, ADMIN);
  await visit(page, ["/admin", "/admin/people", "/admin/teams", "/admin/roles"]);
  await visit(page, ["/admin/dictionaries", "/admin/deleted", "/admin/analysis"]);
  await openAnalysis(page, "Ольга Ключева");
  await expect(page.getByRole("region", { name: "Анализ: Ольга Ключева" })).toBeVisible();
  await expectNoDeadline(page, "the analysis of a person");
  await page.goto("/admin/teams");
  await expect(page.getByRole("region", { name: "Команда: Платформа" })).toBeVisible();
  await expectNoDeadline(page, "the teams list");
  await page.goto("/admin/roles");
  await page.getByRole("link", { name: "Каталогизатор" }).click();
  const { needed } = libraryCounts();
  await expect(page.getByText(`Нужных навыков: ${String(needed)}`)).toBeVisible();
  await expectNoDeadline(page, "the card of a role");
  await page.goto("/admin/people");
  await page.getByRole("button", { name: "Роли: Анна Берёзова" }).click();
  await expectNoDeadline(page, "the opened person of the list");
  await page.getByRole("link", { name: "Анна Берёзова", exact: true }).click();
  await expect(page.getByText("Действует со следующей оценки")).toBeVisible();
  await expectNoDeadline(page, "the form of a person");
});

async function capture(page: Page, name: string): Promise<void> {
  for (const { width, size } of SIZES) {
    await page.setViewportSize({ width, height: 900 });
    const style = await page.addStyleTag({ content: `html { font-size: ${String(size)}% }` });
    const shot = `${name}-${String(width)}-${String(size)}`;
    await page.screenshot({ path: `${SHOTS}/${shot}.png`, fullPage: true });
    expect.soft(await horizontalOverflow(page), shot).toBe(0);
    expect.soft(await outsideOfCards(page), shot).toEqual([]);
    expect.soft(await page.locator(".band,main").evaluateAll(tornWords), shot).toEqual([]);
    await style.evaluate((element) => {
      if (element instanceof HTMLElement) element.remove();
    });
  }
}

test("the screens that named the due date stand without it", async ({ page }) => {
  await signInAs(page, SENT);
  await page.goto("/my/rating");
  await ready(page);
  await capture(page, "sent");
  await switchTo(page, LEAD);
  await page.goto("/group");
  await ready(page);
  await capture(page, "group");
  await switchTo(page, ADMIN);
  await page.goto("/admin/people");
  await ready(page);
  await capture(page, "people");
});

interface OpenTalk {
  readonly request: Locator;
  readonly actions: Locator;
}

/**
All the skills of the person whose talk is open, their request and the ways to act on both.
*/
async function openTalkOf(page: Page): Promise<OpenTalk> {
  await openAnalysis(page, TALKED.name);
  await expect(page.getByRole("region", { name: `Анализ: ${TALKED.name}` })).toBeVisible();
  const chips = page.getByRole("group", { name: "Какие расхождения показать" });
  await expect(chips.getByRole("button", { name: /^Расхождения/u })).not.toContainText(/ 0$/u);
  await chips.getByRole("button", { name: /^Все/u }).click();
  return {
    request: page.getByRole("region", { name: "Просьбы сотрудника" }),
    actions: page.getByRole("button", { name: /^(?:Вопрос лиду: .+|Принять|Отклонить)$/u }),
  };
}

/**
No screen of the employee sends a request now, so it goes the way their page would send it.
*/
async function askAgain(page: Page, reviewId: string): Promise<void> {
  await switchTo(page, TALKED.name);
  await page.goto("/my/rating");
  await ready(page);
  await openAllTopics(page);
  const rated = page.locator(".sk1.done:not(.opt) .nr").first();
  const id = (await rated.getAttribute("id")) ?? "";
  const answer = await page.request.post("/api/trpc/ask", {
    headers: { origin: new URL(page.url()).origin, [PERSON_HEADER]: TALKED.id },
    data: { reviewId, skillId: id.replace(/^name-/u, ""), example: EXAMPLE },
  });
  expect(answer.ok(), await answer.text()).toBe(true);
}

/**
Somebody without points, whoever it is by now: the scenarios before this one rate people in the shared database.
*/
async function openWithoutPoints(page: Page): Promise<string> {
  await page.goto("/admin/analysis");
  const row = page.locator(".al-rows .al-row:has(.al-num:empty)").first();
  const name = await row.locator(".al-name b").innerText();
  await openAnalysis(page, name);
  await expect(page.getByRole("region", { name: `Анализ: ${name}` })).toBeVisible();
  return name;
}

/**
What the open assessment offers; the name is of the person whose points are still promised.
*/
async function readOpenAssessment(page: Page): Promise<string> {
  await signInAs(page, ADMIN);
  await page.goto("/admin/analysis");
  await openTalkOf(page);
  const reviewId = new URL(page.url()).searchParams.get("review") ?? "";
  await askAgain(page, reviewId);
  await switchTo(page, ADMIN);
  await page.goto("/admin/analysis");
  const { request, actions } = await openTalkOf(page);
  await expect(request).toContainText(EXAMPLE);
  await expect(request).toContainText("Ждёт ответа");
  await expect(actions.filter({ hasText: "Уточнить" }).first()).toBeVisible();
  await expect(actions.filter({ hasText: "Принять" })).toBeVisible();
  await expect(actions.filter({ hasText: "Отклонить" })).toBeVisible();
  const waiting = await openWithoutPoints(page);
  await expect(page.locator(".al-wait-line")).toContainText(PROMISE);
  return waiting;
}

async function readLastResults(page: Page, waiting: string): Promise<void> {
  await page.getByRole("link", { name: "Итоги прошлой оценки" }).click();
  await expect(page.locator(".band")).toContainText("Итоги подведены");
  const { request, actions } = await openTalkOf(page);
  await expect(request).toContainText(EXAMPLE);
  await expect(request).toContainText("Без ответа");
  await expect(page.locator(".al-dr").first()).toBeVisible();
  await expect(actions).toHaveCount(0);
  await page.goto("/admin/analysis");
  await openAnalysis(page, waiting);
  await expect(page.locator(".al-wait-line")).toBeVisible();
  await expect(page.locator(".al-wait-line")).not.toContainText(PROMISE);
}

async function sumUp(page: Page): Promise<void> {
  await page.goto("/admin");
  const bar = page.getByRole("region", { name: "Управление оценкой" });
  const buttons = bar.getByRole("button");
  await expect(bar).toContainText("Когда все оценены, подведите итоги: ответы больше не меняются");
  await expect(buttons).toHaveText(["Зафиксировать на дату", "Подвести итоги"]);
  await capture(page, "summary");
  await bar.getByRole("button", { name: "Подвести итоги", exact: true }).click();
  await expect(bar).toContainText("Ответы больше нельзя будет изменить. Продолжить?");
  await expect(buttons).toHaveText(["Отмена", "Подвести итоги"]);
  await capture(page, "question");
  await bar.getByRole("button", { name: "Отмена" }).click();
  await expect(buttons).toHaveText(["Зафиксировать на дату", "Подвести итоги"]);
  await bar.getByRole("button", { name: "Подвести итоги", exact: true }).click();
  await buttons.last().click();
  await expect(buttons).toHaveText(["Начать новую оценку"]);
  await expect(bar.locator("input")).toHaveCount(0);
  await capture(page, "summed-up");
}

async function startAnew(page: Page): Promise<void> {
  await visit(page, ["/admin", "/admin/analysis", "/admin/people"]);
  await switchTo(page, FILLING);
  await visit(page, ["/my/rating"]);
  await switchTo(page, ADMIN);
  await page.goto("/admin");
  const buttons = page.getByRole("region", { name: "Управление оценкой" }).getByRole("button");
  await buttons.click();
  await expect(buttons).toHaveText(["Зафиксировать на дату", "Подвести итоги"]);
  await expect(page.getByRole("region", { name: "По лидам" })).toBeVisible();
  await capture(page, "started");
}

test("the results are summed up on the spot, stay readable, and a new assessment starts", async ({
  page,
}) => {
  test.slow();
  const waiting = await test.step("an open talk offers its actions", () =>
    readOpenAssessment(page));
  await test.step("the results are summed up", () => sumUp(page));
  await test.step("the last results are only read", () => readLastResults(page, waiting));
  await test.step("a new assessment starts with one press", () => startAnew(page));
});

test("the new assessment asks about the products of the dictionary", async ({ page }) => {
  await signInAs(page, FILLING);
  await page.goto("/my/rating");
  await openAllTopics(page);
  const names = page.locator('[data-topic="Продукты"] .sk1 .nm');
  await expect(names.filter({ hasText: "Book search" })).toHaveCount(1);
  await expect(names.filter({ hasText: "Клуб чтения" })).toHaveCount(1);
});

// The new assessment asks the same reviewer again: a clean sheet for the way that starts at the card.
test("the assigned administrator sends the whole rating from the card of the person", async ({
  page,
}) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin");
  const member = page.locator(".sum-member", { hasText: LEAD });
  await expect(member).toContainText("Оценить");
  await page.goto("/admin/person/viktor-ozerov");
  await page.getByRole("link", { name: "Оценить", exact: true }).click();
  await expect(page).toHaveURL(/\/group\/[^/]+\/rating$/u);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(LEAD);
  await answerAndSend(page);
  await page.getByRole("link", { name: "Дашборд", exact: true }).click();
  const state = member.locator(".tag");
  await expect(state).toHaveText("самооценка не начата");
  await expect(member.locator(".sum-go")).toHaveCount(0);

  await switchTo(page, LEAD);
  await page.goto("/my/rating");
  await fillRequired(page);
  await expect(page.getByRole("button", { name: "Отправить", exact: true })).toHaveCount(0);
  await page.reload();
  await openAllTopics(page);
  await expect(page.locator(".sk1:not(.opt):not(.done)")).toHaveCount(0);

  await switchTo(page, ADMIN);
  await page.goto("/admin");
  await expect(state).toHaveText("оценён");
  await expect(member.locator(".sum-go")).toHaveCount(0);
});
