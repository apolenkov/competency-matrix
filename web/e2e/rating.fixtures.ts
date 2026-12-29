import { expect, type Locator, type Page } from "@playwright/test";

import { ready, withRatingRefresh } from "./steps.fixtures.ts";

/**
Capture every row, including unanswered ones, so undo cannot hide an unexpected change in another row.
*/
export function topicMarks(topic: Locator): Promise<number[]> {
  return topic
    .locator(".sk1")
    .evaluateAll((rows) =>
      rows.map((row) =>
        [...row.querySelectorAll('[role="radio"]')].findIndex(
          (radio) => radio.getAttribute("aria-checked") === "true",
        ),
      ),
    );
}

// Two unanswered role skills followed by two optional products in the next topic.
export async function rateAcrossBlank(page: Page): Promise<string[]> {
  const sheet = page.locator(".sheet-main");
  const rows = sheet.locator(".sk1");
  const before = await topicMarks(sheet);
  const first = before.indexOf(-1);
  expect(first).toBeGreaterThanOrEqual(0);
  const blanks = [-1, -1, -1, -1];
  expect(before.slice(first, first + blanks.length)).toEqual(blanks);
  await rows.nth(first).getByRole("radio").first().focus();
  await withRatingRefresh(page, () => page.keyboard.press("1"));
  await expect(rows.nth(first + 1).locator(".k:focus")).toHaveCount(1);
  const beforeEnter = await topicMarks(sheet);
  await page.keyboard.press("Enter");
  await expect(rows.nth(first + 2).locator(".k:focus")).toHaveCount(1);
  expect(await topicMarks(sheet)).toEqual(beforeEnter);
  await withRatingRefresh(page, () => page.keyboard.press("3"));
  await expect(rows.nth(first).getByRole("radio").nth(1)).toBeChecked();
  await expect(
    rows
      .nth(first + 2)
      .getByRole("radio")
      .last(),
  ).toBeChecked();
  const hintOffset = 3;
  await expect(rows.nth(first + hintOffset).locator(".k:focus")).toHaveCount(1);
  return rows.evaluateAll(
    (items, start) => [items[start]?.id ?? "", items[start + 2]?.id ?? ""],
    first,
  );
}

/**
The strip under the stuck head names the filling for the screen reader; it is the same number
the person reads in the head.
*/
export async function countsOf(page: Page): Promise<{ filled: number; total: number }> {
  await ready(page);
  const label = (await page.locator(".strip").getAttribute("aria-label")) ?? "";
  const found = /Заполнено (\d+) из (\d+)/u.exec(label);
  if (found === null) {
    throw new Error(`the sheet does not name its filling in: ${label}`);
  }
  return { filled: Number(found[1]), total: Number(found[2]) };
}

export function saveLine(page: Page): Locator {
  return page.locator(".sfoot .save");
}

/**
How many rows of the sheet have an answer right now.
*/
export async function filledOf(page: Page): Promise<number> {
  const { filled } = await countsOf(page);
  return filled;
}

/**
The report the bottom bar gives after a mass press.
*/
export function wordLine(page: Page): Locator {
  return page.locator(".sfoot .word");
}

/**
One value button of one skill row of the canvas, by the place of the row and the value.
*/
export function mark(page: Page, row: number, value: number): Locator {
  return page.getByRole("radiogroup").nth(row).getByRole("radio").nth(value);
}
