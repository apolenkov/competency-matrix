import { expect, type Page, test } from "@playwright/test";

import { tapProblems } from "./geometry.fixtures.ts";
import { libraryCounts } from "./role-counts.fixtures.ts";
import {
  fillHead,
  openAllTopics,
  openRating,
  ready,
  signInAs,
  withRatingRefresh,
} from "./steps.fixtures.ts";

/**
Read the rows independently of the model, including the topic and answer of each hidden skill
once the filter is lifted.
*/
function sheetRows(root: Page) {
  return root.locator(".sk1").evaluateAll((rows) =>
    rows.map((row) => ({
      id: row.id,
      topic: row.closest<HTMLElement>("[data-topic]")?.dataset.topic ?? "",
      mark: [...row.querySelectorAll('[role="radio"]')].findIndex(
        (radio) => radio.getAttribute("aria-checked") === "true",
      ),
    })),
  );
}

test("a filtered topic names and fills only matching blanks and undo restores the sheet", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs(page, "Виктор Озеров");
  await openRating(page, "Ольга Ключева");
  await openAllTopics(page);
  const before = await sheetRows(page);
  const main = page.getByRole("button", { name: /^Только \d+ главн/u });
  await main.click();
  await expect(main).toHaveAttribute("aria-pressed", "true");
  const shown = await sheetRows(page);
  const ids = new Set(shown.map((row) => row.id));
  const hidden = before.filter((row) => row.mark === -1 && !ids.has(row.id));
  const topic =
    shown.find((row) => row.mark === -1 && hidden.some((other) => other.topic === row.topic))
      ?.topic ?? "";
  expect(topic).toBeTruthy();
  const selected = shown.filter((row) => row.topic === topic && row.mark === -1);
  const excluded = hidden.filter((row) => row.topic === topic);
  expect(selected.length).toBeGreaterThan(0);
  expect(excluded.length).toBeGreaterThan(0);
  const scope = `Пустых для оценки: ${selected.length}. Пустых вне фильтра: ${excluded.length}.`;
  const head = page.getByRole("group", { name: `Тема «${topic}». ${scope}`, exact: true });
  await expect(head.getByText(`Только главные · ${String(selected.length)} `)).toBeVisible();
  expect(await head.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await fillHead(head, 2);
  await expect(page.locator(".sfoot .word")).toContainText(`Поставлено ${selected.length}`);
  await expect(page.locator(".sfoot .save")).toHaveText("Сохранено");
  await main.click();
  await expect(main).toHaveAttribute("aria-pressed", "false");
  const chosen = new Set(selected.map((row) => row.id));
  const after = before.map((row) => (chosen.has(row.id) ? { ...row, mark: 2 } : row));
  expect(await sheetRows(page)).toEqual(after);
  await page.locator(".sfoot .word").getByRole("button", { name: "Отменить" }).click();
  await expect(page.locator(".sfoot .word")).toContainText(`Отменено: ${selected.length}`);
  await expect(page.locator(".sfoot .save")).toHaveText("Сохранено");
  expect(await sheetRows(page)).toEqual(before);
  await page.reload();
  await openAllTopics(page);
  await expect.poll(() => sheetRows(page)).toEqual(before);
});

test("only matching rows change after a single confirmation", async ({ page }) => {
  await signInAs(page, "Виктор Озеров");
  await openRating(page, "Ольга Ключева");
  await openAllTopics(page);
  const main = page.getByRole("button", { name: /^Только \d+ главн/u });
  const rateByHand = async (id: string): Promise<void> => {
    await page.locator(`[id="${id}"]`).getByRole("radio").nth(1).click();
  };
  const all = await sheetRows(page);
  await main.click();
  await expect(main).toHaveAttribute("aria-pressed", "true");
  const filtered = await sheetRows(page);
  const shown = new Set(filtered.map((row) => row.id));
  await main.click();
  const inside = all.find((row) => row.mark === -1 && shown.has(row.id))?.id ?? "";
  const outside = all.find((row) => row.mark === -1 && !shown.has(row.id))?.id ?? "";
  await rateByHand(inside);
  await rateByHand(outside);

  await main.click();
  const head = page.locator(".row.all");
  await head.locator(".mass").click();
  const dialog = page.getByRole("dialog", { name: "Оценить группу" });
  await dialog.getByRole("radio").nth(3).check();
  await expect(dialog.getByRole("status")).toContainText("Будет заменено 1 ответ.");
  await expect(page.locator(`[id="${inside}"]`).getByRole("radio").nth(1)).toBeChecked();
  await dialog.getByRole("button", { name: "Применить" }).click();
  await main.click();
  const replaced = await sheetRows(page);
  const after = new Map(replaced.map((row) => [row.id, row.mark]));
  expect(after.get(inside)).toBe(3);
  expect(after.get(outside)).toBe(1);

  // One undo restores both hand marks.
  await page.locator(".word").getByRole("button", { name: "Отменить" }).click();
  await expect(page.locator(".sfoot .save")).toHaveText("Сохранено");
  const byHand = new Set([inside, outside]);
  const expected = all.map((row) => (byHand.has(row.id) ? { ...row, mark: 1 } : row));
  expect(await sheetRows(page)).toEqual(expected);

  // Restore the shared training sheet to blank for subsequent scenarios.
  await page.getByRole("button", { name: "Очистить всё" }).click();
  await page.getByRole("button", { name: "Очистить", exact: true }).click();
  await expect(page.locator(".sfoot .save")).toHaveText("Сохранено");
});

async function footerTop(page: Page): Promise<number> {
  await page.locator("html").evaluate((node) => {
    node.scrollTo({ top: 0, behavior: "instant" });
  });
  const title = page.locator(".sk1 .nr").first();
  await expect(title).toBeVisible();
  const top = await page.locator(".sfoot").evaluate((node) => node.getBoundingClientRect().top);
  const bottom = await title.evaluate((node) => node.getBoundingClientRect().bottom);
  expect(bottom).toBeLessThanOrEqual(top);
  return top;
}

async function checkSavePosition(page: Page): Promise<void> {
  const left = await page.locator(".sk1:not(.done, .opt)").count();
  await expect(page.locator(".sheet-count")).toContainText(`ещё ${String(left)}`);
  const before = await footerTop(page);
  const first = page.locator(".sk1.done:not(.opt)").first();
  const marks = first.getByRole("radio");
  const index = await marks.evaluateAll((rows) =>
    rows.findIndex((node) => node.getAttribute("aria-checked") === "true"),
  );
  expect(index).toBeGreaterThanOrEqual(0);
  const other = marks.nth(index === 0 ? 1 : 0);
  await withRatingRefresh(page, () => other.check());
  try {
    await expect(page.locator(".sfoot .save")).toHaveText("Сохранено");
    expect(await footerTop(page)).toBe(before);
  } finally {
    await withRatingRefresh(page, () => marks.nth(index).check());
  }
}

async function checkEnds(page: Page): Promise<void> {
  await checkSavePosition(page);
  const skills = page.locator(".sk1");
  for (const row of [skills.first(), skills.last()]) {
    await row.evaluate((node) => {
      node.scrollIntoView({ block: "center", behavior: "instant" });
    });
    const marks = row.getByRole("radio");
    await expect(marks).toHaveCount(4);
    const buttons = await marks.all();
    for (const mark of buttons) await mark.click({ trial: true });
  }
}

/**
Before the sending: the own sheet with the offer of the last answers, the lead's one and the one in place of the lead.
*/
for (const [person, path] of [
  ["Денис Полянский", "/my/rating"],
  ["Виктор Озеров", "/group"],
  ["Нина Полевая", "/admin/person/denis-polyansky/rate"],
] as const) {
  test(`at 360 with the font at 160 % ${person} sees the first skill on ${path}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await signInAs(page, person);
    if (path === "/group") await openRating(page, "Денис Полянский");
    else await page.goto(path);
    await openAllTopics(page);
    await page.addStyleTag({ content: "html { font-size: 160% }" });
    const name = await page.locator(".sk1 .nr").first().boundingBox();
    const bar = await page.locator(".sfoot").boundingBox();
    expect((name?.y ?? 0) + (name?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
    expect(await tapProblems(page), "small tap areas").toEqual([]);
    if (path === "/my/rating") await checkEnds(page);
    await page.getByRole("button", { name: "Оценить группу: навыки роли" }).click();
    await expect(page.getByRole("dialog").getByRole("radio")).toHaveCount(4);
  });
}

// A saved rating of one triggers the replacement warning for both zero and three.
async function savedTopic(page: Page) {
  const answered = '.sk1:has(.v1[aria-checked="true"])';
  const group = page.locator(`.sheet [data-topic]:has(${answered})`).first();
  const id = await group
    .locator(answered)
    .first()
    .evaluate((element) => CSS.escape(element.id));
  return { row: page.locator(`#${id}`), opener: group.locator(".hd .mass") };
}

async function checkZeroWarning(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio").first().check();
  const warning = dialog.getByRole("status");
  await expect(warning).toContainText("Будет заменено");
  await expect(warning).toBeInViewport({ ratio: 1 });
  for (const name of ["Отмена", "Применить"]) {
    await expect(dialog.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
  }
}

test("a topic opens after cancelling the group on a short phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 480 });
  await signInAs(page, "Денис Полянский");
  await page.goto("/my/rating");
  await openAllTopics(page);
  await page.addStyleTag({ content: "html { font-size: 160% }" });
  const { row, opener } = await savedTopic(page);
  const dialog = page.getByRole("dialog");
  const cancel = dialog.getByRole("button", { name: "Отмена" });
  await page.getByRole("button", { name: "Оценить группу: навыки роли" }).click();
  await cancel.click();
  await expect(dialog).toHaveCount(0);
  await opener.click();
  await expect(dialog).toHaveAccessibleName(/^Оценить тему/u);
  await cancel.click();
  await expect(dialog).toHaveCount(0);
  await expect(row.getByRole("radio").nth(1)).toBeChecked();
});

for (const [width, scale] of [
  [1440, 100],
  [360, 100],
  [360, 160],
] as const) {
  test(`the mass dialog moves no row at ${String(width)} and ${String(scale)}%`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await signInAs(page, "Денис Полянский");
    await page.goto("/my/rating");
    await openAllTopics(page);
    await page.addStyleTag({ content: `html {font-size:${String(scale)}%}` });
    const { row, opener } = await savedTopic(page);
    await expect(row.getByRole("radio").nth(1)).toBeChecked();
    const dialog = page.getByRole("dialog");
    const top = (): Promise<number> =>
      row.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
    const before = await top();
    await opener.click();
    if (width === 360 && scale === 160) await checkZeroWarning(page);
    await dialog.getByRole("radio").nth(3).check();
    await expect(dialog.getByRole("status")).toContainText("Будет заменено");
    expect(await top()).toBe(before);
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true,
    );
    await page.screenshot({ path: `.artifacts/bulk-ask/${String(width)}-${String(scale)}.png` });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    await expect(row.getByRole("radio").nth(1)).toBeChecked();
    // Shift with a digit asks in the same dialog, the mark already chosen.
    await row.getByRole("radio").nth(1).focus();
    await page.keyboard.press("Shift+Digit3");
    await expect(dialog.getByRole("radio").nth(3)).toBeChecked();
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(row.getByRole("radio").nth(1)).toBeChecked();
  });
}

test("one Library topic holds the skills of the role and the others", async ({ page }) => {
  await signInAs(page, "Виктор Озеров");
  await page.goto("/my/rating");
  await ready(page);
  const library = page.locator('[data-topic="Library"]');
  await expect(library).toHaveCount(1);
  await expect(library.locator(".sk1")).toHaveCount(3);
  await expect(library.locator(".sk1.opt")).toHaveCount(0);
  await expect(page.getByText("необязательно")).toHaveCount(0);
  await library.locator(".fold").click();
  await expect(library.locator(".sk1")).toHaveCount(0);
  await page
    .locator("nav.toc:visible")
    .getByRole("button", { name: /^Library/u })
    .click();
  await expect(library).toBeInViewport();
  await expect(library.locator(".sk1")).toHaveCount(3);
  await library.locator(".sk1").first().getByRole("radio").first().focus();
  await page.keyboard.press("Shift+Digit2");
  await expect(library.locator(".sk1.done")).toHaveCount(3);
  // The count of the topic and of the sheet stays with the skills of the role.
  await expect(library.locator(".hd .sub").first()).toHaveText("3 из 3");
  await expect(page.locator(".strip")).toHaveAttribute("aria-valuenow", "3");
  await page.locator(".word").getByRole("button", { name: "Отменить" }).click();
  await expect(page.locator(".sk1.done")).toHaveCount(0);
  await expect(page.locator(".sfoot .save")).toHaveText("Сохранено");
});

test("the whole sheet fills and undoes precisely the role even when all topics are open", async ({
  page,
}) => {
  await signInAs(page, "Виктор Озеров");
  await page.goto("/my/rating");
  await openAllTopics(page);
  const { scored } = libraryCounts();
  const before = await sheetRows(page);
  const role = page.locator(".sk1:not(.opt)");
  await expect(role).toHaveCount(scored);
  await fillHead(page.locator(".row.all"), 2);
  const word = page.locator(".sfoot .word");
  await expect(word).toContainText(`Поставлено ${String(scored)}`);
  await expect(page.locator(".sk1.done:not(.opt)")).toHaveCount(scored);
  await expect(page.locator(".sk1.done")).toHaveCount(scored);
  await expect(page.getByRole("button", { name: /^К пустому/u })).toHaveCount(0);
  const empty = page.getByRole("button", { name: "Только пустые" });
  await empty.click();
  await expect(page.locator("section[data-topic]")).toHaveCount(0);
  await empty.click();
  await word.getByRole("button", { name: "Отменить" }).click();
  await expect(word).toContainText(`Отменено: ${String(scored)}`);
  await expect(page.locator(".sfoot .save")).toHaveText("Сохранено");
  expect(await sheetRows(page)).toEqual(before);
});
