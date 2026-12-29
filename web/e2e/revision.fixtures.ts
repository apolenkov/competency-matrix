import { expect, type Locator, type Page } from "@playwright/test";

const CURRENT_ATTRIBUTE = "aria-current";
const HEADING = ":scope > details > summary";
const PREVIEW = ":scope > .rev-preview";
const CURRENT_MARK = "текущая версия";
const RESTORE_KIND = "возврат версии";

/**
A version row of the open sheet's journal only: direct children of its list, so the
delta lists nested inside a row never look like versions and a revision list standing
outside `#sheet-history` is never touched.
*/
const ROWS = "#sheet-history .rev-list > ul > li.rev-item";

/**
The mark of the current version stands on the first row and on that row alone.
*/
async function expectCurrentMarked(page: Page): Promise<void> {
  const first = page.locator(ROWS).nth(0);
  await expect(first).toHaveAttribute(CURRENT_ATTRIBUTE, "true");
  await expect(first.locator(HEADING)).toContainText(CURRENT_MARK);
  const second = page.locator(ROWS).nth(1);
  await expect(second).not.toHaveAttribute(CURRENT_ATTRIBUTE, "true");
  await expect(second.locator(HEADING)).not.toContainText(CURRENT_MARK);
}

/**
The record of the current version opens on its summary and lists its deltas.
*/
async function expectCurrentDeltasShown(page: Page): Promise<void> {
  const details = page.locator(ROWS).nth(0).locator(":scope > details");
  if ((await details.getAttribute("open")) === null)
    await details.locator(":scope > summary").click();
  await expect(details.locator(".rev-delta").first()).toBeVisible();
}

// Visibility alone allows two blocks to cover each other.
async function expectAbove(block: Locator, next: Locator): Promise<void> {
  await expect(block).toBeVisible();
  await expect(next).toBeVisible();
  const bottom = await block.evaluate((element) => element.getBoundingClientRect().bottom);
  const top = await next.evaluate((element) => element.getBoundingClientRect().top);
  expect(bottom).toBeLessThanOrEqual(top);
}

// Check local overflow even when the page itself fits the viewport.
async function expectFitsWidth(preview: Locator): Promise<void> {
  const isWithinWidth = await preview.evaluate((box) => {
    for (let parent = box.parentElement; parent !== null; parent = parent.parentElement) {
      if (parent.scrollWidth > parent.clientWidth) return false;
    }
    return [box, ...box.querySelectorAll("ul, .rev-delta, .rev-note")].every(
      (element) => element.scrollWidth <= element.clientWidth,
    );
  });
  expect(isWithinWidth, "the preview and its parents fit their width").toBe(true);
}

/**
The previous version offers a compare; its preview opens inside that same row and shows
the differences, not the empty answer.
*/
async function expectComparisonShown(page: Page): Promise<void> {
  const second = page.locator(ROWS).nth(1);
  await second.getByRole("button", { name: "Сравнить", exact: true }).click();
  const preview = second.locator(PREVIEW);
  const title = preview.getByText("Как изменится лист", { exact: true });
  const list = preview.locator(":scope > ul");
  const question = preview.getByRole("group", { name: "Вернуть эту версию?", exact: true });
  await expectAbove(title, list);
  await expectAbove(list, question);
  await expect(preview.locator(".rev-delta").first()).toBeVisible();
  const parts = await preview.locator(".rev-delta, .rev-note").all();
  for (const part of parts) {
    await expectAbove(part, question);
  }
  await expectFitsWidth(preview);
}

/**
The way back closes the preview and takes nothing away from the journal.
*/
async function expectComparisonCancelled(page: Page): Promise<void> {
  const second = page.locator(ROWS).nth(1);
  await second.locator(PREVIEW).getByRole("button", { name: "Отмена" }).click();
  await expect(second.locator(PREVIEW)).toHaveCount(0);
}

/**
The deed stands in the preview of the previous version and closes it once done.
*/
async function confirmRestoreOfSecond(page: Page): Promise<void> {
  const preview = page.locator(ROWS).nth(1).locator(PREVIEW);
  await preview.getByRole("button", { name: "Вернуть версию" }).click();
  await expect(preview).toHaveCount(0);
}

/**
After a restore the journal starts with the new record, marked both as current and
as a version restore.
*/
async function expectRestoredMarked(page: Page): Promise<void> {
  const head = page.locator(ROWS).nth(0);
  await expect(head).toHaveAttribute(CURRENT_ATTRIBUTE, "true");
  const summary = head.locator(HEADING);
  await expect(summary).toContainText(RESTORE_KIND);
  await expect(summary).toContainText(CURRENT_MARK);
}

/**
After the reload the journal hides behind the summary of `#sheet-history` itself,
which is not a summary of any single record.
*/
async function openHistoryAgain(page: Page): Promise<void> {
  const panel = page.locator("#sheet-history");
  if ((await panel.getAttribute("open")) === null) await panel.locator(":scope > summary").click();
  await expect(page.locator(ROWS).nth(0)).toBeVisible();
}

// The new restore record moves the original second row to third place.
async function expectIdenticalVersion(page: Page): Promise<void> {
  const rows = page.locator(ROWS);
  const count = await rows.count();
  const original = rows.nth(2);
  await original.getByRole("button", { name: "Сравнить", exact: true }).click();
  const preview = original.locator(PREVIEW);
  const notice = preview.getByRole("alert");
  await expect(notice).toHaveText("Отличий от текущей версии нет.");
  await expect(preview.getByRole("button", { name: "Вернуть версию" })).toHaveCount(0);
  const close = preview.getByRole("button", { name: "Закрыть", exact: true });
  await expectAbove(notice, close);
  await expectFitsWidth(preview);
  await close.click();
  await expect(preview).toHaveCount(0);
  await expect(rows).toHaveCount(count);
}

/**
The whole way of a version restore on a screen where `#sheet-history` is open and holds
at least two different versions, the previous one differing from the current.
*/
export async function expectRevisionRestore(page: Page): Promise<void> {
  await expectCurrentMarked(page);
  await expectCurrentDeltasShown(page);
  const before: number = await page.locator(ROWS).count();
  await expectComparisonShown(page);
  await expectComparisonCancelled(page);
  await expect(page.locator(ROWS)).toHaveCount(before);
  await expectComparisonShown(page);
  await confirmRestoreOfSecond(page);
  await expect(page.locator(ROWS)).toHaveCount(before + 1);
  await expectRestoredMarked(page);
  await page.reload();
  await openHistoryAgain(page);
  await expectRestoredMarked(page);
  await expectIdenticalVersion(page);
}
