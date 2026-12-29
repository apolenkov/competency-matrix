import { expect, type Locator, type Page, test } from "@playwright/test";

import { openAllTopics, openRating, ready, signInAs } from "./steps.fixtures.ts";

async function openSheet(page: Page, width: number, text = 100): Promise<Locator> {
  await page.setViewportSize({ width, height: 900 });
  await signInAs(page, "Денис Полянский");
  await page.goto("/my/rating");
  await ready(page);
  await openAllTopics(page);
  await page.addStyleTag({ content: `html { font-size: ${String(text)}% }` });
  const name = page.locator(".sk1 .nr").nth(3);
  await name.evaluate((button) => {
    button.scrollIntoView({ block: "center" });
  });
  return name;
}

test("a skill hint stays under the pointer and leaves on Escape or exit", async ({ page }) => {
  const name = await openSheet(page, 1440);
  const tip = page.getByRole("tooltip");
  const before = await name.boundingBox();
  await name.hover();
  await expect(tip).toBeInViewport({ ratio: 1 });
  await expect(tip.locator(".explanation")).not.toHaveText("");
  await expect(tip).not.toContainText("3 · Сложные задачи");
  expect(await name.boundingBox()).toEqual(before);
  await page.screenshot({ path: ".artifacts/small/hover-1440.png" });
  await audit(page);
  await tip.hover();
  await expect(tip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await name.hover();
  await expect(tip).toBeVisible();
  await page.mouse.move(1, 1);
  await expect(tip).toHaveCount(0);
  await page.locator(".sk1").nth(3).getByRole("radio").last().hover();
  await expect(tip).toHaveText("Сложные задачи");
});

test("Tab describes a skill and Enter toggles its details", async ({ page }) => {
  const name = await openSheet(page, 1440);
  await name.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleDescription(/\S/u);
  const description = await page.getByRole("tooltip").innerText();
  await page.keyboard.press("Enter");
  await expect(page.locator(".skill-details .explanation")).toHaveText(description);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Пример из работы" })).toBeVisible();
  await audit(page);
  await page.keyboard.press("Enter");
  await expect(name).toHaveAttribute("aria-expanded", "false");
});

test.describe("touch", () => {
  test.use({ hasTouch: true });
  for (const text of [100, 160]) {
    test(`one inline explanation at 360 and ${String(text)}%`, async ({ page }) => {
      const name = await openSheet(page, 360, text);
      const before = await name.boundingBox();
      await name.tap();
      const details = page.locator(".skill-details");
      await expect(details).toHaveCount(1);
      await expect(details.getByRole("radio")).toHaveCount(0);
      expect(await name.boundingBox()).toEqual(before);
      if (text === 160) await page.setViewportSize({ width: 360, height: 1600 });
      await name.evaluate((button) => {
        const head = button.ownerDocument.querySelector(".shead");
        button.ownerDocument.defaultView?.scrollBy(
          0,
          button.getBoundingClientRect().top - (head?.clientHeight ?? 0) - 16,
        );
      });
      await page.screenshot({ path: `.artifacts/small/open-360-${String(text)}.png` });
      expect(await page.locator("html").evaluate((root) => root.scrollWidth)).toBe(360);
      await page.setViewportSize({ width: 360, height: 900 });
      const next = page.locator(".sk1 .nr").nth(4);
      await next.evaluate((button) => {
        button.scrollIntoView({ block: "center" });
      });
      const at = await next.boundingBox();
      await next.tap();
      await expect(details).toHaveCount(1);
      await expect(next).toHaveAttribute("aria-expanded", "true");
      const after = await next.boundingBox();
      if (!after || !at) throw new Error("Missing name");
      expect(Math.abs(after.y - at.y)).toBeLessThanOrEqual(0.5);
      await next.tap();
      await expect(details).toHaveCount(0);
    });
  }
});

async function audit(page: Page): Promise<void> {
  const path = process.env.MATRIX_AXE_PATH;
  if (!path) return;
  await page.addScriptTag({ path });
  const violations = await page.evaluate(
    "axe.run().then(r=>r.violations.map(v=>[v.id,v.nodes.length,v.nodes[0].target]))",
  );
  expect(violations).toEqual([]);
}

const LEVELS = [
  "0 · Не знаю",
  "1 · Делаю с помощью",
  "2 · Делаю сам",
  "3 · Решаю сложные задачи и учу других",
];

test("one rating guide above the sheet and own skills", async ({ page }) => {
  await openSheet(page, 1440);
  await expect(page.getByRole("list", { name: "Шкала оценки" }).locator("li")).toHaveText(LEVELS);
  await expect(page.locator(".own-skills")).toHaveCount(1);
  const count = await page.locator(".shead .cnt").innerText();
  await expect(page.locator(".toc b")).toHaveCount(0);
  const need = page.locator(".sk1:not(.opt)");
  const total = String(await need.count());
  const done = String(await page.locator(".sk1.done:not(.opt)").count());
  expect(count).toBe(`${done} из ${total}`);
  const library = page.locator('[data-topic="Library"]');
  const names = await library.locator(".sk1 .nr").allTextContents();
  expect(names).toEqual([
    "Find a book on the shelf",
    "Borrow a book at the desk",
    "Return a book on time",
  ]);
  const progress = await library.locator(".hd .nm > .sub").innerText();
  await expect(
    page
      .locator(".toc button")
      .filter({ hasText: /^Library/u })
      .first(),
  ).toContainText(progress.replace(" из ", "/"));
  const group = library.locator(".hd");
  await group.getByRole("button", { name: "Оценить тему: Library" }).click();
  const dialog = page.getByRole("dialog", { name: "Оценить тему „Library“" });
  await expect(dialog.getByRole("radio")).toHaveCount(4);
  await dialog.getByRole("radio").nth(2).check();
  await expect(dialog.getByRole("status")).not.toBeEmpty();
  await page.keyboard.press("Escape");
});

for (const [person, path, size] of [
  ["Денис Полянский", "/my/rating", 100],
  ["Денис Полянский", "/my/rating", 160],
  ["Виктор Озеров", "/group", 160],
  ["Нина Полевая", "/admin/person/denis-polyansky/rate", 160],
] as const) {
  test(`one compact rating guide for ${person} at ${String(size)}%`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await signInAs(page, person);
    if (path === "/group") await openRating(page, "Денис Полянский");
    else await page.goto(path);
    await openAllTopics(page);
    await page.addStyleTag({ content: `html { font-size: ${String(size)}% }` });
    const toggle = page.getByRole("button", { name: "Что значат 0–3" });
    const guide = page.locator(".rating-guide ul");
    await expect(guide).toHaveCount(1);
    await expect(guide).toBeHidden();
    const first = page.locator(".sk1 .nr").first();
    await expect(first).toBeInViewport({ ratio: 1 });
    const name = await first.boundingBox();
    const bar = await page.locator(".sfoot").boundingBox();
    expect((name?.y ?? 0) + (name?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
    await toggle.click();
    await expect(guide).toBeVisible();
    await expect(guide.locator("li")).toHaveText(LEVELS);
    await toggle.click();
    await expect(guide).toBeHidden();
    await first.click();
    await expect(page.locator(".skill-details .explanation")).toBeVisible();
    await expect(page.locator(".skill-details")).not.toContainText("0 · Не знаю");
  });
}
