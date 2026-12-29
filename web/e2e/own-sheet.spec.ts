/**
The own sheet as a whole: one press empties it and one undo brings every answer back, and personal changes
produce reversible versions, even when the issued result is already fixed.
*/
import { expect, test } from "@playwright/test";

import { DESKTOP, LARGE_PHONE_TEXT, PHONE } from "./geometry.fixtures.ts";
import { expectRevisionRestore } from "./revision.fixtures.ts";
import { checkRevisionWidth } from "./revision-widths.fixtures.ts";
import { openAllTopics, ready, signInAs, withRatingRefresh } from "./steps.fixtures.ts";

test("the whole sheet is cleared after confirmation and comes back in one undo", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAs(page, "Денис Полянский");
  await page.goto("/my/rating");
  await ready(page);
  await openAllTopics(page);
  const done = page.locator(".sk1.done");
  const saved = page.locator(".sfoot .save");
  const before = await done.count();
  expect(before).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Очистить всё" }).click();
  await page.screenshot({ path: ".artifacts/small/clear-1440.png" });
  await page.getByRole("button", { name: "Очистить", exact: true }).click();
  await expect(done).toHaveCount(0);
  await expect(page.locator(".word")).toContainText(`Очищено: ${String(before)}`);
  await expect(page.getByRole("button", { name: "Очистить всё" })).toHaveCount(0);
  await expect(saved).toHaveText("Сохранено");
  await expect(page.locator(".save-at")).toHaveText(/^\d{2}:\d{2}$/u);

  await page.locator(".word").getByRole("button", { name: "Отменить" }).click();
  await expect(done).toHaveCount(before);
  await expect(saved).toHaveText("Сохранено");
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(done).toHaveCount(before);
});

test.describe("far from Moscow", () => {
  test.use({ timezoneId: "Asia/Vladivostok" });

  test("the hour of saving is the Moscow one, as in the journal", async ({ page }) => {
    await signInAs(page, "Денис Полянский");
    await page.goto("/my/rating");
    await ready(page);
    await openAllTopics(page);
    await page.clock.setFixedTime("2026-12-26T09:05:00Z");
    await page.getByRole("button", { name: "Очистить всё" }).click();
    await page.getByRole("button", { name: "Очистить", exact: true }).click();
    await expect(page.locator(".save-at")).toHaveText("12:05");
    await page.locator(".word").getByRole("button", { name: "Отменить" }).click();
    await expect(page.locator(".sfoot .save")).toHaveText("Сохранено");
    await page.waitForLoadState("networkidle");
  });
});

test("a complete sheet stays editable and its previous version can be restored", async ({
  page,
}) => {
  await signInAs(page, "Ольга Ключева");
  await page.goto("/my/rating");
  await openAllTopics(page);
  await expect(page.getByRole("button", { name: /^(?:Отправить|Отозвать)$/u })).toHaveCount(0);
  const first = page.locator(".sk1.done:not(.opt)").first();
  const marks = first.getByRole("radio");
  const original = await first.getByRole("radio", { checked: true }).getAttribute("aria-label");
  const changed = (await marks.first().isChecked()) ? marks.nth(1) : marks.first();
  await withRatingRefresh(page, () => changed.check());
  await expect(changed).toBeChecked();
  await page.locator("#sheet-history > summary").click();
  await expect(page.locator(".rev-item").first()).toContainText("Ольга Ключева");
  await page.locator(".rev-item > details > summary").first().click();
  for (const { width, text, name } of [DESKTOP, PHONE, LARGE_PHONE_TEXT]) {
    await page.setViewportSize({ width, height: 900 });
    await page.addStyleTag({ content: `html {font-size: ${String(text)}%}` });
    await checkRevisionWidth(page);
    await page.locator("#sheet-history > summary").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `.artifacts/journal/versions-${name}.png` });
  }
  await expectRevisionRestore(page);
  await openAllTopics(page);
  expect(await first.getByRole("radio", { checked: true }).getAttribute("aria-label")).toBe(
    original,
  );
  await expect(changed).not.toBeChecked();
});

test("an issued result leaves the personal sheet editable", async ({ page }) => {
  await signInAs(page, "Анна Берёзова");
  await page.goto("/my/rating");
  await openAllTopics(page);
  await expect(page.getByText(/Выданные итоги остаются прежними/u)).toBeVisible();
  await expect(page.getByRole("radio").first()).toBeEnabled();
  await expect(page.getByRole("button", { name: /^(?:Отправить|Отозвать)$/u })).toHaveCount(0);
});
