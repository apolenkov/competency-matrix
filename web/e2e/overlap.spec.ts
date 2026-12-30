import { expect, test } from "@playwright/test";

import { overlaps } from "./overlap.fixtures.ts";
import { ready, signInAs } from "./steps.fixtures.ts";

const SCREENS = [
  "/admin",
  "/admin/analysis",
  "/admin/people",
  "/admin/teams",
  "/admin/roles",
  "/admin/dictionaries",
  "/admin/dictionaries/jobs",
  "/admin/dictionaries/grades",
  "/admin/dictionaries?show=deleted",
  "/admin/journal",
];

test("the topics and the scale take the whole width of the page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await signInAs(page, "Нина Полевая");
  await page.goto("/admin/roles");
  await ready(page);
  const topics = await page.getByRole("region", { name: "Темы навыков" }).boundingBox();
  const scale = await page.getByRole("region", { name: "Шкала оценок" }).boundingBox();
  const roles = await page.locator(".rl-wrap").boundingBox();
  expect([topics?.x, topics?.width]).toEqual([roles?.x, roles?.width]);
  expect([scale?.x, scale?.width]).toEqual([roles?.x, roles?.width]);
});

test("a long name of a topic stays inside the ground of its skills", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs(page, "Нина Полевая");
  await page.goto("/admin/roles");
  await ready(page);
  await page
    .getByRole("button", { name: /^Навыки темы/u })
    .first()
    .click();
  const heading = page.locator(".dg-skills h4").first();
  await expect(heading).toBeVisible();
  const { text, room } = await heading.evaluate((element) => {
    element.append("ИнтеграцияМикросервисныхПриложенийСКорпоративнымиСистемами");
    return { text: element.scrollWidth, room: element.clientWidth };
  });
  expect(room).toBeGreaterThan(0);
  expect(text).toBeLessThanOrEqual(room);
});

for (const width of [360, 1440]) {
  test(`no text stands over another at ${String(width)} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await signInAs(page, "Нина Полевая");
    for (const path of SCREENS) {
      await page.goto(path);
      await ready(page);
      expect(await overlaps(page), path).toEqual([]);
    }
  });

  test(`the skills of a topic stand under its line at ${String(width)} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await signInAs(page, "Нина Полевая");
    await page.goto("/admin/roles");
    await ready(page);
    const fold = page.getByRole("button", { name: /^Навыки темы/u }).first();
    await fold.click();
    expect(await overlaps(page)).toEqual([]);
    // The basket of the topic is within reach: its question opens cleanly without overlap.
    const topics = page.getByRole("region", { name: "Темы навыков" });
    const topic = page.locator(".ask-place", { has: fold }).first();
    await topic
      .locator(".dg-row")
      .getByRole("button", { name: /^Удалить/u })
      .click();
    await expect(
      topics.getByRole("button", { name: /^(?:Заменить и удалить|Понятно)$/u }),
    ).toBeVisible();
    expect(await overlaps(page)).toEqual([]);
  });
}
