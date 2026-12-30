import { expect, type Locator, test } from "@playwright/test";

import { roleCatalog } from "../server/store/current-catalog.ts";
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

interface TopicBeforeDelete {
  readonly name: string;
  readonly topicCount: number;
  readonly skillCount: number;
}

async function readTopicBeforeDelete(topics: Locator, topic: Locator): Promise<TopicBeforeDelete> {
  const name = ((await topic.locator(".dg-name").textContent()) ?? "").trim();
  const topicCount = await topics.locator(".dg-row").count();
  const skillCount = await topic.locator(".rl-sk").count();
  expect(name).not.toBe("");
  expect(topicCount).toBeGreaterThan(0);
  if (process.env.MATRIX_URL === undefined) {
    const { skills } = roleCatalog();
    expect(topicCount).toBe(new Set(skills.map(({ block }) => block)).size);
    expect(skillCount).toBe(skills.filter(({ block }) => block === name).length);
  }
  return { name, topicCount, skillCount };
}

async function expectTopicDeleteAsk(
  topics: Locator,
  { name, topicCount, skillCount }: TopicBeforeDelete,
): Promise<void> {
  const ask = topics.locator(".cfm");
  await expect(ask).toBeVisible();
  const drop = ask.getByRole("button", { name: "Удалить", exact: true });
  const replace = ask.getByRole("button", { name: "Заменить и удалить", exact: true });
  const understand = ask.getByRole("button", { name: "Понятно", exact: true });
  const replacement = ask.getByRole("combobox", { name: "Замена" });
  if (topicCount === 1 && skillCount > 0) {
    await expect(ask).toContainText(`«${name}» — последнее значение, удалить нельзя.`);
    await expect(understand).toBeVisible();
    await expect(replace).toHaveCount(0);
    await expect(drop).toHaveCount(0);
    await expect(replacement).toHaveCount(0);
    return;
  }
  await expect(understand).toHaveCount(0);
  if (skillCount > 0) {
    await expect(replace).toBeVisible();
    await expect(replacement).toBeVisible();
    await expect(drop).toHaveCount(0);
    return;
  }
  await expect(drop).toBeVisible();
  await expect(replace).toHaveCount(0);
  await expect(replacement).toHaveCount(0);
}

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
    const topic = topics.locator(".ask-place", { has: fold }).first();
    const before = await readTopicBeforeDelete(topics, topic);
    await topic
      .locator(".dg-row")
      .getByRole("button", { name: /^Удалить/u })
      .click();
    await expectTopicDeleteAsk(topics, before);
    expect(await overlaps(page)).toEqual([]);
  });
}
