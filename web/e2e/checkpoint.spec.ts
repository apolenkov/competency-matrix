import { expect, type Locator, type Page, test } from "@playwright/test";

import { DESKTOP, LARGE_PHONE_TEXT } from "./geometry.fixtures.ts";
import { ready, signInAs } from "./steps.fixtures.ts";

const ADMIN = "Нина Полевая";
const DATE = "Зафиксировать на дату";
const CLOSE = "Подвести итоги";
const MINIMUM = 44;

async function checkpointCount(status: Locator): Promise<number> {
  if ((await status.count()) === 0) return 0;
  const versions = /Всего версий: (\d+)/u.exec(await status.innerText());
  if (versions === null) throw new Error("Missing checkpoint count");
  return Number(versions[1]);
}

async function assertActionsApart(page: Page, bar: Locator): Promise<void> {
  const save = bar.getByRole("button", { name: DATE, exact: true });
  const close = bar.getByRole("button", { name: CLOSE, exact: true });
  for (const { width, text, name } of [DESKTOP, LARGE_PHONE_TEXT]) {
    await page.setViewportSize({ width, height: 900 });
    await page.addStyleTag({ content: `html { font-size: ${String(text)}% }` });
    await expect(save).toBeEnabled();
    await expect(close).toBeEnabled();
    await bar.screenshot({ path: `.artifacts/checkpoint/${name}.png` });
    const first = await save.boundingBox();
    const second = await close.boundingBox();
    if (!first || !second) throw new Error("Missing action on the assessment panel");
    for (const box of [first, second]) {
      expect(box.height).toBeGreaterThanOrEqual(MINIMUM);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
  }
}

test("a dated checkpoint leaves the assessment open after reload and cancel", async ({ page }) => {
  await signInAs(page, ADMIN);
  const bar = page.getByRole("region", { name: "Управление оценкой" });
  await assertActionsApart(page, bar);
  const status = bar.getByRole("status");
  const expected = (await checkpointCount(status)) + 1;
  await bar.getByRole("button", { name: DATE, exact: true }).click();
  await expect.poll(() => checkpointCount(status)).toBe(expected);
  const saved = await status.innerText();
  await page.reload();
  await ready(page);
  await expect(status).toHaveText(saved);

  await bar.getByRole("button", { name: CLOSE, exact: true }).click();
  await expect(bar.locator(".ad-period-lines")).toBeHidden();
  await expect(bar.getByRole("button")).toHaveText(["Отмена", CLOSE]);
  await bar.getByRole("button", { name: "Отмена", exact: true }).click();
  await expect(bar.getByRole("button")).toHaveText([DATE, CLOSE]);
  await expect(status).toHaveText(saved);
});
