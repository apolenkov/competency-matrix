import { expect, type Locator, type Page, test } from "@playwright/test";

import { required } from "../../src/logic/required.ts";
import { sheetSkills } from "../server/store/catalog.ts";
import { currentCatalog } from "../server/store/current-catalog.ts";
import { TRAINING_NOTES, trainingRatings } from "../server/training/training-people.ts";
import {
  countsOf,
  filledOf,
  mark,
  rateAcrossBlank,
  saveLine,
  topicMarks,
  wordLine,
} from "./rating.fixtures.ts";
import { libraryCounts } from "./role-counts.fixtures.ts";
import {
  expectStableRatingFocus,
  fillHead,
  openAllTopics,
  openRating,
  ready,
  recordAnswers,
  signInAs,
  withRatingRefresh,
} from "./steps.fixtures.ts";

const DENIS = required(trainingRatings(currentCatalog().skills).get("denis-polyansky"));
const DENIS_FILLED = DENIS.filter((row) => row.self !== null).length;

async function previousBlanks(page: Page): Promise<number> {
  const rows = await page
    .locator(".sk1:not(.done)")
    .evaluateAll((items) => items.map((item) => item.id));
  return DENIS.filter(({ skillId }) => rows.includes(`row-${skillId}`)).length;
}

function takenMessage(count: number): string {
  const form = new Intl.PluralRules("ru").select(count);
  const plural = form === "few" ? "навыка" : "навыков";
  const word = form === "one" ? "навык" : plural;
  return `Заполнено ${String(count)} ${word}`;
}

async function openOwnSheet(page: Page): Promise<void> {
  await page.getByRole("link", { name: "Оценить навыки" }).click();
  await expect(page).toHaveURL(/\/my\/rating$/u);
  await expect(page.locator("section.shead")).toBeVisible();
  await openAllTopics(page);
  await expect(page.locator(".sk1").first()).toBeVisible();
}

async function expectLevels(pop: Locator, row: Locator): Promise<void> {
  await expect(row.getByRole("radio")).toHaveCount(4);
  await expect(pop).not.toContainText(/Стоит:|[0-3] · /u);
  await expect(pop.getByRole("button", { name: /^[0-3] /u })).toHaveCount(0);
}

async function topicName(topic: Locator): Promise<string> {
  return (await topic.getAttribute("data-topic")) ?? "";
}

/**
The place of the first blank row among the rows of a topic, counted before anything marks it.
*/
async function firstBlank(topic: Locator): Promise<number> {
  return topic
    .locator(".sk1")
    .evaluateAll((rows) => rows.findIndex((row) => !row.classList.contains("done")));
}

/**
The topic whose rows hold the focus right now; an empty string while focus sits elsewhere.
*/
async function focusedTopic(page: Page): Promise<string> {
  return page
    .locator(":focus")
    .first()
    .evaluate((element) => {
      const section = element.closest("section[data-topic]");
      return section instanceof HTMLElement ? (section.dataset.topic ?? "") : "";
    });
}

/**
The lead's canvas with every topic open: the sheet signs in, opens and unfolds. The section it
returns is the first topic that still keeps `atLeast` blanks: the scenario counts from what the
canvas shows and never trusts what the earlier scenarios left on it.
*/
async function blankTopic(page: Page, atLeast: number): Promise<Locator> {
  await signInAs(page, "Виктор Озеров");
  await openOwnSheet(page);
  const sections = page.locator("section[data-topic]");
  const count = await sections.count();
  let index = 0;
  for (; index < count; index += 1) {
    if ((await sections.nth(index).locator(".sk1:not(.done)").count()) >= atLeast) break;
  }
  expect(index).toBeLessThan(count);
  return sections.nth(index);
}

/**
One press of a head's fold: closed the head keeps its row and hides its rows, open it shows them.
*/
async function foldHead(head: Locator, name: string, isClosed: boolean): Promise<void> {
  await head
    .getByRole("button", { name: `${isClosed ? "Свернуть" : "Развернуть"}: ${name}` })
    .click();
}

/**
The zero press includes the one hand answer after confirmation.
*/
async function fillTheHead(head: Locator, word: Locator, changed: number): Promise<void> {
  await fillHead(head, 0);
  await expect(word).toContainText(`Поставлено ${String(changed)}`);
}

/**
The canvas after a press was taken back: `blanks` blanks again, the hand answer still standing —
the cancel reached the fill and nothing else.
*/
async function expectUndone(undone: {
  readonly word: Locator;
  readonly topic: Locator;
  readonly hand: Locator;
  readonly blanks: number;
  readonly changed: number;
}): Promise<void> {
  const { word, topic, hand, blanks, changed } = undone;
  await expect(word).toContainText(`Отменено: ${String(changed)}`);
  await expect(topic.locator(".sk1:not(.done)")).toHaveCount(blanks);
  await expect(hand).toBeChecked();
}

test("the sheet counts the keys and keeps its gaps and examples without a send action", async ({
  page,
}) => {
  await signInAs(page, "Денис Полянский");
  await openAllTopics(page);
  const start = await countsOf(page);
  expect(start.filled).toBe(DENIS_FILLED);
  expect(start.total).toBe(libraryCounts().scored);
  await expect(page.getByRole("radiogroup")).toHaveCount(sheetSkills(currentCatalog()).length);

  // Wait for each save separately. Enter moves without rating.
  const ratedIds = await rateAcrossBlank(page);
  const afterKeys =
    DENIS_FILLED + DENIS.filter(({ skillId }) => ratedIds.includes(`row-${skillId}`)).length;
  expect(await filledOf(page)).toBe(afterKeys);
  await expect(saveLine(page)).toHaveText("Сохранено");

  // Opening the explanation must leave both a blank and a rated skill unchanged.
  const focused = page.locator(".sk1:focus-within");
  await expect(focused).toHaveCount(1);
  await expectStableRatingFocus(page);
  const rated = page
    .locator(".sk1")
    .filter({ has: page.getByRole("radio", { checked: true }) })
    .first();
  for (const row of [focused, rated]) {
    const hint = row.locator(".nr");
    await hint.scrollIntoViewIfNeeded();
    await expect(hint).toBeInViewport();
    await hint.click();
    const pop = page.locator(".skill-details");
    await expect(pop.locator(".explanation")).not.toHaveText("");
    await expectLevels(pop, row);
    await expect(row.getByRole("radio", { checked: true })).toHaveCount(row === rated ? 1 : 0);
    await page.keyboard.press("Escape");
    await expect(pop).toHaveCount(0);
    await expect(hint).toBeFocused();
  }
  expect(await filledOf(page)).toBe(afterKeys);

  const added = await previousBlanks(page);
  await page.reload();
  const afterReload = await countsOf(page);
  expect(afterReload.filled).toBe(afterKeys);
  const send = page.getByRole("button", { name: /^(?:Отправить|Отозвать)$/u });
  await expect(send).toHaveCount(0);
  const left = afterReload.total - afterReload.filled;
  await expect(page.getByRole("button", { name: `К пустому · ${String(left)}` })).toBeVisible();
  const take = page.getByRole("button", { name: /Взять мои оценки за .+, потом поправить/u });
  expect(added).toBeGreaterThan(0);
  const takenLine = takenMessage(added);
  const full = afterKeys + added;
  await expect(take).toBeVisible();
  await withRatingRefresh(page, () => take.click());
  await expect(page.getByText(takenLine, { exact: true })).toBeVisible();
  await expect.poll(() => filledOf(page)).toBe(full);
  const revert = page.getByRole("button", { name: "Вернуть", exact: true });
  await withRatingRefresh(page, () => revert.click());
  expect(await filledOf(page)).toBe(afterKeys);
  await expect(page.getByText(takenLine, { exact: true })).toHaveCount(0);
  await expect(saveLine(page)).toHaveText("Сохранено");
  await expect(take).toBeVisible();
  await withRatingRefresh(page, () => take.click());
  await expect(page.getByText(takenLine, { exact: true })).toBeVisible();
  await expect.poll(() => filledOf(page)).toBe(full);

  // Taking all previous role answers leaves optional rows blank and no gaps to confirm.
  expect(full).toBe(start.total);
  await expect(page.getByRole("button", { name: /К пустому/u })).toHaveCount(0);
  await page.reload();
  expect(await filledOf(page)).toBe(full);
  await expect(send).toHaveCount(0);
  await expect(page.locator(".rev-item").first()).toHaveAttribute("aria-current", "true");

  // Keep the shared training sheet incomplete for the later analysis scenarios.
  await page.locator("#sheet-history > summary").click();
  const previous = page.locator(".rev-item").nth(1);
  await previous.getByRole("button", { name: "Сравнить", exact: true }).click();
  await previous.getByRole("button", { name: "Вернуть версию" }).click();
  await expect.poll(() => filledOf(page)).toBe(afterKeys);
});

test("a change is not lost when the connection breaks", async ({ page, context }) => {
  await signInAs(page, "Виктор Озеров");
  await openOwnSheet(page);
  expect(await filledOf(page)).toBe(0);
  await context.setOffline(true);
  await page.keyboard.press("2");
  await expect(saveLine(page)).toHaveText("Не сохранилось, проверьте связь");
  await context.setOffline(false);
  await expect(saveLine(page)).toHaveText("Сохранено");
  await page.reload();
  expect(await filledOf(page)).toBe(1);
});

test("a stale window cannot overwrite the revision saved in a second window", async ({
  page,
  context,
}) => {
  await signInAs(page, "Виктор Озеров");
  await openOwnSheet(page);
  await mark(page, 1, 1).check();
  await expect(saveLine(page)).toHaveText("Сохранено");
  await page.waitForLoadState("networkidle");
  const second = await context.newPage();
  await second.goto("/my/rating");
  await ready(second);
  await openAllTopics(second);
  await mark(second, 1, 3).check();
  await expect(saveLine(second)).toHaveText("Сохранено");
  await mark(page, 2, 2).check();
  await expect(page.getByText(/Лист изменился в другом окне/u)).toBeVisible();
  await page.reload();
  await openAllTopics(page);
  await expect(mark(page, 1, 3)).toBeChecked();
  await expect(mark(page, 2, 2)).not.toBeChecked();
});

test("a mass press works over a folded topic, and one cancel returns the earlier answers", async ({
  page,
}) => {
  const topic = await blankTopic(page, 2);
  const name = await topicName(topic);
  const head = topic.locator(".row.hd");
  const rows = await topic.locator(".sk1").count();
  // Undo must restore a hand answer too.
  const hand = topic
    .locator(".sk1")
    .nth(await firstBlank(topic))
    .getByRole("radio")
    .nth(3);
  await hand.check();
  const original = await topicMarks(topic);
  const blanks = original.filter((value) => value === -1).length;
  const changed = original.filter((value) => value !== 0).length;
  const word = wordLine(page);
  const expectBack = async (): Promise<void> => {
    await expectUndone({ word, topic, hand, blanks, changed });
    expect(await topicMarks(topic)).toEqual(original);
  };

  // The zero answer over a whole topic fills the blanks and replaces the hand answer.
  await fillTheHead(head, word, changed);
  await expect(topic.locator(".sk1.done")).toHaveCount(rows);
  await expect(hand).not.toBeChecked();

  // The cancel link takes the whole press back; the rows that were blank are blank again.
  await word.getByRole("button", { name: "Отменить" }).click();
  await expectBack();

  /*
  The topic folds away and its rows leave the canvas — the press over the closed head answers
  the whole head, not only the part that stands open.
  */
  await foldHead(head, name, true);
  await expect(topic.locator(".sk1")).toHaveCount(0);
  await expect(head).toBeInViewport();
  await fillTheHead(head, word, changed);
  // Ctrl+Z cancels the same press at once, the hidden rows included.
  await page.keyboard.press("Control+KeyZ");
  await foldHead(head, name, false);
  await expectBack();

  // The sheet includes the fold. Equal marks need no change and are not conflicts.
  const sheet = page.locator(".sheet-main");
  const before = await topicMarks(sheet);
  const role = await sheet
    .locator(".sk1:not(.opt)")
    .evaluateAll((rows) =>
      rows.map((item) =>
        [...item.querySelectorAll('[role="radio"]')].findIndex(
          (radio) => radio.getAttribute("aria-checked") === "true",
        ),
      ),
    );
  expect(role).toHaveLength(libraryCounts().scored);
  await foldHead(head, name, true);
  await expect(topic.locator(".sk1")).toHaveCount(0);
  const set = role.filter((value) => value === -1).length;
  const left = role.filter((value) => value !== -1 && value !== 2).length;
  expect(left).toBeGreaterThan(0);
  await fillHead(page.locator(".row.all"), 2);
  await expect(word).toContainText(`Поставлено ${String(set + left)}`);
  // And Ctrl+Z takes the whole sheet press back over the folded rows as well.
  await page.keyboard.press("Control+KeyZ");
  await expect(word).toContainText(`Отменено: ${String(set + left)}`);
  await foldHead(head, name, false);
  await expect.poll(() => topicMarks(sheet)).toEqual(before);
  await expect(saveLine(page)).toHaveText("Сохранено");
});

test("keys carry over from one topic to the next without a click", async ({ page }) => {
  const topic = await blankTopic(page, 1);
  const name = await topicName(topic);
  const rows = await topic.locator(".sk1").count();
  for (let pressed = 0; pressed < rows; pressed += 1) await page.keyboard.press("2");
  await expect(topic.locator(".row.hd .nm > .sub.small")).toHaveText(/^([1-9]\d*) из \1$/u);
  // The presses ran past the border of the topic: focus now stands in another topic.
  expect(await focusedTopic(page)).not.toBe(name);
});

test("«К пустому» jumps the focus and the view to a skill without a mark", async ({ page }) => {
  await signInAs(page, "Виктор Озеров");
  await openOwnSheet(page);
  await expect(page.locator(".sk1").first()).toBeVisible();
  await page.mouse.wheel(0, 20_000);
  await page.getByRole("button", { name: /^К пустому/u }).click();
  const now = page.locator(".sk1:focus-within");
  await expect(now).toBeInViewport();
  await expect(now.getByRole("radio", { checked: true })).toHaveCount(0);
});

test("the history link stays in sight while the canvas scrolls", async ({ page }) => {
  await signInAs(page, "Денис Полянский");
  const link = page.locator(".sfoot").getByRole("link", { name: "История" });
  await expect(link).toBeInViewport();
  await page.mouse.wheel(0, 4000);
  await expect(link).toBeInViewport();
  await link.click();
  await expect(page.locator("#sheet-history")).toHaveAttribute("open", "");
});

test("at the foot of the sheet the last topic is lit and the skill explains itself", async ({
  page,
}) => {
  await signInAs(page, "Виктор Озеров");
  await openOwnSheet(page);
  await page.mouse.wheel(0, 100_000);
  await expect(page.locator(".sk1").last()).toBeInViewport();
  await expect(page.locator(".strip i").last()).toHaveAttribute("title", "Продукты");
  await expect(page.locator(".strip i").last()).toHaveClass(/cur/);
  const last = page.locator(".sk1").last();
  const hint = last.locator(".nr");
  await hint.click();
  const pop = page.locator(".skill-details");
  await pop.scrollIntoViewIfNeeded();
  await expect(pop).toBeInViewport();
  await expect(pop.locator(".explanation")).not.toHaveText("");
  await expectLevels(pop, last);
  await page.keyboard.press("Escape");
  await expect(pop).toHaveCount(0);
  await expect(hint).toBeFocused();
});

test("the employee receives nothing of the reviewer before the issue", async ({ page }) => {
  const answers = recordAnswers(page);
  await signInAs(page, "Игорь Лугов");
  // The start page depends on the rights of the moment, and the specs share one database.
  await page.goto("/my/rating");
  await ready(page);
  await openAllTopics(page);
  await expect(page.getByRole("radio").first()).toBeEnabled();
  await expect(page.getByRole("button", { name: "Отправить", exact: true })).toHaveCount(0);
  await page.goto("/group");
  await page.waitForLoadState("networkidle");
  const received = await answers();
  expect(received).toContain(TRAINING_NOTES["igor-lugov"]?.self);
  expect(received).not.toContain(TRAINING_NOTES["igor-lugov"]?.lead);
});

test("the self-rating never reaches the reviewer, sending included", async ({ page }) => {
  const answers = recordAnswers(page);
  const note = TRAINING_NOTES["olga-klyucheva"]?.self ?? "";
  await signInAs(page, "Виктор Озеров");
  await openRating(page, "Ольга Ключева");
  await openAllTopics(page);
  const main = page.getByRole("button", { name: /^Только \d+ главн/u });
  await main.click();
  const groups = await page.getByRole("radiogroup").all();
  for (const group of groups) {
    await group.getByRole("radio").nth(2).check();
  }
  // The training note belongs to the first skill of the catalogue, which may not be a main one.
  await main.click();
  await page.locator(".sk1").first().getByRole("radio").nth(2).check();
  await expect(saveLine(page)).toHaveText("Сохранено");
  expect(await answers()).not.toContain(note);
  await page.getByRole("button", { name: "Отправить" }).click();
  await expect(page.getByRole("button", { name: "Отозвать" })).toBeVisible();
  await checkOpenSection(page);
  await expect(page.getByText(/самооценк[аиуой]+ \d/u)).toHaveCount(0);
  expect(await answers()).not.toContain(note);
});

test("keyboard and explicit topic undo restore every answer after saving", async ({ page }) => {
  await signInAs(page, "Денис Полянский");
  await openAllTopics(page);
  const topic = page.locator("section[data-topic]:has(.sk1:not(.done))").first();
  await expect(topic).toBeVisible();
  const selector = await topic.evaluate((element) => `#${CSS.escape(element.id)}`);
  const chosen = page.locator(selector);
  const before = await topicMarks(chosen);
  const filled = before.map(() => 2);
  expect(filled).not.toEqual(before);

  for (const method of ["keyboard", "button"]) {
    await fillHead(chosen.locator(".hd"), 2);
    await expect.poll(() => topicMarks(chosen)).toEqual(filled);
    await expect(saveLine(page)).toHaveText("Сохранено");
    if (method === "keyboard") await page.keyboard.press("Control+KeyZ");
    else await wordLine(page).getByRole("button", { name: "Отменить" }).click();
    await expect.poll(() => topicMarks(chosen)).toEqual(before);
    await expect(saveLine(page)).toHaveText("Сохранено");
  }
  await page.reload();
  await openAllTopics(page);
  await expect.poll(() => topicMarks(chosen)).toEqual(before);
});

async function checkOpenSection(page: Page): Promise<void> {
  const locked = page.locator(".sk1 .sent-mark");
  const saved = await locked.allTextContents();
  expect(saved.length).toBeGreaterThan(0);
  await page.context().setOffline(true);
  const section = page.locator("section[data-topic]:has(.sk1 .k:enabled)").first();
  await fillHead(section.locator(".hd"), 2);
  await expect(section.locator(".sk1 .k:enabled[aria-checked=true]").first()).toBeVisible();
  expect(await locked.allTextContents()).toEqual(saved);
}
