// A press on a role tells why it has its percent, and the screen holds it at every width.
import { expect, type Page, test } from "@playwright/test";

import { currentCatalog } from "../server/store/current-catalog.ts";
import { horizontalOverflow, outsideOfCards, tornWords } from "./geometry.fixtures.ts";
import { expectRoleTextFits } from "./role-geometry.fixtures.ts";
import { openAnalysis, ready, signInAs } from "./steps.fixtures.ts";

const ADMIN = "Нина Полевая";
const PERSON = "Игорь Лугов";
const SHOTS = new URL("../../.artifacts/role-reasons", import.meta.url).pathname;
const SCREENS = [
  { name: "1440", width: 1440, text: 100 },
  { name: "768", width: 768, text: 100 },
  { name: "768-160", width: 768, text: 160 },
  { name: "360", width: 360, text: 100 },
  { name: "360-160", width: 360, text: 160 },
];

/**
Runs in the browser: the rows whose words lie over one another.
*/
function crossed(rows: Element[]): string[] {
  return rows
    .filter((row) => {
      const boxes = Array.from(row.children, (child) => child.getBoundingClientRect()).filter(
        ({ width, height }) => width > 0 && height > 0,
      );
      return boxes.some((box, index) =>
        boxes
          .slice(index + 1)
          .some(
            (next) =>
              Math.min(box.right, next.right) - Math.max(box.left, next.left) > 1 &&
              Math.min(box.bottom, next.bottom) - Math.max(box.top, next.top) > 1,
          ),
      );
    })
    .map((row) => row.textContent);
}

/**
Runs in the browser: the names and numbers that stick out of their own row, even by one letter.
*/
function pastRow(rows: Element[]): string[] {
  return rows
    .filter((row) => {
      const edge = row.getBoundingClientRect().right + 0.5;
      return [...row.querySelectorAll("b, span")].some((element) => {
        const range = new Range();
        range.selectNodeContents(element);
        return range.getBoundingClientRect().right > edge;
      });
    })
    .map((row) => row.textContent);
}

/**
Every role with all of its topics open: the two short lists, the topics and the skills.
*/
async function checkEveryRole(page: Page, name: string): Promise<void> {
  const rows = page.locator(".rr-leaders li, .rr-topic summary, .rr-skill");
  const roles = await page.locator(".al-role").all();
  for (const role of roles) {
    if ((await role.getAttribute("aria-expanded")) === "false") await role.click();
    await expect(role).toHaveAttribute("aria-expanded", "true");
    await page.locator(".rr-topic:not([open])").evaluateAll((topics) => {
      for (const topic of topics) topic.setAttribute("open", "");
    });
    expect.soft(await rows.evaluateAll(pastRow), name).toEqual([]);
    await expectRoleTextFits(page);
    expect.soft(await rows.evaluateAll(tornWords), name).toEqual([]);
    expect.soft(await horizontalOverflow(page), name).toBe(0);
  }
}

async function openPerson(page: Page): Promise<void> {
  await signInAs(page, ADMIN);
  await page.goto("/admin/analysis");
  await openAnalysis(page, PERSON);
  await expect(page.locator(".al-roles")).toBeVisible();
  await ready(page);
}

async function capture(page: Page, name: string): Promise<void> {
  await expectRoleTextFits(page);
  expect.soft(await horizontalOverflow(page), name).toBe(0);
  expect.soft(await outsideOfCards(page), name).toEqual([]);
  const block = page.locator(".al-roles");
  expect.soft(await block.evaluateAll(tornWords), name).toEqual([]);
  expect
    .soft(await block.locator("summary, .rr-topic li, .rr-leaders li").evaluateAll(crossed), name)
    .toEqual([]);
  expect
    .soft(
      await block.locator(".rr-leaders li, .rr-topic summary, .rr-skill").evaluateAll(pastRow),
      name,
    )
    .toEqual([]);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" });
  await block.screenshot({ path: `${SHOTS}/${name}-block.png`, animations: "disabled" });
}

for (const { name, width, text } of SCREENS) {
  test(`the reasons of a role fit ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 2600 });
    await openPerson(page);
    await page.addStyleTag({ content: `html { font-size: ${String(text)}% }` });
    await capture(page, `role-${name}`);
    await page.locator(".al-role").first().click();
    await page.locator(".rr-topic summary").first().click();
    await expect(page.locator(".rr-topic[open]")).toHaveCount(1);
    await capture(page, `open-${name}`);
    const heights = await page
      .locator(".al-role, .rr-topic summary")
      .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height));
    if (width === 360) expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
    await checkEveryRole(page, name);
  });
}

/**
Runs in the browser: whether the eye sees the element, not something that lies over it.
*/
function isInSight(element: Element): boolean {
  const { left, top, width, height } = element.getBoundingClientRect();
  return [top + 1, top + height / 2, top + height - 1].every((y) =>
    element.contains(element.ownerDocument.elementFromPoint(left + width / 2, y)),
  );
}

for (const { name, width, text } of SCREENS) {
  test(`a pressed role stays in sight under the stuck bar at ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openPerson(page);
    await page.addStyleTag({ content: `html { font-size: ${String(text)}% }` });
    const roles = page.locator(".al-role");
    // The long reasons of the role above close at every press and pull the pressed one up.
    for (const index of [0, 1, 4, 5, 3]) {
      const role = roles.nth(index);
      await role.click();
      await expect(role).toHaveAttribute("aria-expanded", "true");
      await expect.poll(() => role.locator(".al-num").evaluate(isInSight)).toBe(true);
      expect(await role.locator("span").first().evaluate(isInSight)).toBe(true);
    }
    await page.screenshot({ path: `${SHOTS}/pressed-${name}.png`, animations: "disabled" });
  });
}

const NBSP = "\u{A0}";
// Fixed sample expectations for the top role on library.json.
const TOP_ROLE = {
  name: "Библиограф",
  percent: `83,33${NBSP}%`,
  leaders: [
    {
      title: "Больше всего дали",
      rows: [
        { name: "Borrow a book at the desk", share: `50,00${NBSP}%` },
        { name: "Find a book on the shelf", share: `33,33${NBSP}%` },
      ],
    },
    {
      title: "Больше всего не хватает",
      rows: [{ name: "Find a book on the shelf", share: `16,67${NBSP}%` }],
    },
  ],
} as const;

async function expectTopRoleLeaders(page: Page): Promise<void> {
  for (const { title, rows } of TOP_ROLE.leaders) {
    const items = page.locator(".rr-leaders > div", { hasText: title }).locator("li");
    await expect(items).toHaveCount(rows.length);
    await expect(items.locator("span")).toHaveText(rows.map(({ name }) => name));
    await expect(items.locator("b")).toHaveText(rows.map(({ share }) => share));
  }
}

test("every role is closed at first, then one is open at a time, from the keyboard too", async ({
  page,
}) => {
  await openPerson(page);
  const roles = page.locator(".al-role");
  const opened = page.locator(".al-role[aria-expanded='true']");
  await expect(roles).toHaveCount(currentCatalog().roles.length);
  await expect(opened).toHaveCount(0);
  await roles.first().click();
  await expect(roles.first()).toHaveAttribute("aria-expanded", "true");
  await expect(roles.first()).toContainText(TOP_ROLE.name);
  await expect(roles.first()).toContainText(TOP_ROLE.percent);
  await expectTopRoleLeaders(page);
  await expect(page.locator(".rr-topic summary").first()).toContainText(/\d из \d+,\d{2}\s%/u);
  await roles.nth(1).focus();
  await page.keyboard.press("Enter");
  await expect(roles.nth(1)).toHaveAttribute("aria-expanded", "true");
  await expect(opened).toHaveCount(1);
  await expect(page.locator(".rr-panel")).toHaveCount(1);
  await page.keyboard.press("Tab");
  await expect(page.locator(".rr-topic summary").first()).toBeFocused();
  await page.keyboard.press("Enter");
  const topic = page.locator(".rr-topic").first();
  await expect(topic).toHaveAttribute("open", "");
  await expect(topic.locator(".rr-skill").first()).toContainText(
    /не знаю|с помощью|без помощи|сложные задачи|нет ответа/u,
  );
  await roles.nth(1).click();
  await expect(page.locator(".rr-panel")).toHaveCount(0);
});

test("another person opens with every role closed", async ({ page }) => {
  await openPerson(page);
  await page.locator(".al-role").nth(2).click();
  await page.locator(".al-side a", { hasText: "Мария Снегова" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Мария Снегова" })).toBeVisible();
  await expect(page.locator(".al-role").first()).toBeVisible();
  await expect(page.locator(".al-role[aria-expanded='true']")).toHaveCount(0);
});

test("an unsent self-rating has no role scores and says why", async ({ page }) => {
  await openPerson(page);
  await expect(page.locator(".al-role").first()).toContainText(/\d+,\d{2}\s%/u);
  await page.locator(".al-side a", { hasText: "Денис Полянский" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Денис Полянский" })).toBeVisible();
  await expect(page.locator(".al-role")).toHaveCount(0);
  await expect(page.locator(".al-roles")).toContainText("самооценка в работе");
});

test("the list says that a person is filling, without two bare numbers", async ({ page }) => {
  await signInAs(page, ADMIN);
  await page.goto("/admin/analysis");
  const row = page.locator(".al-row", { hasText: "Денис Полянский" });
  await expect(row).toContainText("Самооценка в работе");
  await expect(row).not.toContainText(/\d+ из \d+/u);
});
