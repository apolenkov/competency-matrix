import { expect, type Locator, type Page, test } from "@playwright/test";

import { checkAnalysisMenu } from "./analysis-menu.fixtures.ts";
import {
  checkChoices,
  checkFrame,
  checkLabels,
  checkTabs,
  DESKTOP,
  horizontalOverflow,
  LARGE_PHONE_TEXT,
  outsideOfCards,
  PHONE,
  tapProblems,
  tornWords,
} from "./geometry.fixtures.ts";
import { openAllTopics, openAnalysis, openRating, ready, signInAs } from "./steps.fixtures.ts";

const SHOTS = new URL("../../.artifacts/shots", import.meta.url).pathname;
/**
Enlarge the text on the phone, tablet and desktop without changing the viewport.
*/
const SCREENS = [
  PHONE,
  LARGE_PHONE_TEXT,
  { name: "390", width: 390, text: 100 },
  { name: "768", width: 768, text: 100 },
  { name: "768-large", width: 768, text: 160 },
  { name: "1024", width: 1024, text: 100 },
  { name: "1200", width: 1200, text: 100 },
  DESKTOP,
  { name: "1440-large", width: 1440, text: 160 },
];

test("the width check detects even one pixel of content overflow", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.setContent(
    '<!doctype html><style>html{scrollbar-gutter:stable}body{margin:0}</style><main style="height:1200px"></main>',
  );
  expect(await horizontalOverflow(page)).toBe(0);
  await page.locator("body").evaluate((body) => {
    const extra = body.ownerDocument.createElement("div");
    extra.style.width = `${String(body.clientWidth + 1)}px`;
    extra.style.height = "1px";
    body.append(extra);
  });
  expect(await horizontalOverflow(page)).toBe(1);
});

async function check(page: Page, name: string, text: number): Promise<void> {
  await ready(page);
  await page.addStyleTag({ content: `html { font-size: ${String(text)}% }` });
  await page.locator("body").evaluate(async (body) => {
    await body.ownerDocument.fonts.ready;
  });
  await checkLabels(page, name);
  await checkFrame(page, name);
  await checkChoices(page, name);
  const overflow = await horizontalOverflow(page);
  expect.soft(overflow, `${name} is wider than the screen`).toBe(0);
  await checkTabs(page, name);
  expect.soft(await outsideOfCards(page), `${name} has content outside of its card`).toEqual([]);
  const words = await page.locator(".band, .shead, main").evaluateAll(tornWords);
  expect.soft(words, `${name} has a word torn in two`).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true, animations: "disabled" });
}

async function checkScreen(page: Page, name: string, text: number): Promise<void> {
  await check(page, name, text);
  if (page.viewportSize()?.width === 360) {
    expect.soft(await tapProblems(page), `${name} has a small tap area`).toEqual([]);
  }
}

/**
A wide row unfolds; a phone keeps the filters and the actions of a person in windows.
*/
async function checkRow(page: Page, name: string, text: number): Promise<void> {
  const arrow = page.getByRole("button", { name: "Роли: Анна Берёзова" });
  if (await arrow.isVisible()) {
    await arrow.click();
    await expect(page.locator(".pl-detail")).toBeVisible();
    await checkScreen(page, `people-open-${name}`, text);
    return;
  }
  for (const button of ["Фильтры", "Действия: Анна Берёзова"]) {
    await page.getByRole("button", { name: button }).click();
    await checkScreen(page, `people-window-${name}`, text);
    await page.getByRole("button", { name: "Закрыть" }).click();
  }
}

async function checkPeople(page: Page, name: string, text: number): Promise<void> {
  await page.goto("/admin/people");
  await checkScreen(page, `admin-people-${name}`, text);
  await checkRow(page, name, text);
  await page.getByRole("link", { name: "Анна Берёзова", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Анна Берёзова" })).toBeVisible();
  await checkScreen(page, `admin-person-${name}`, text);
  const folds = await page.locator("main summary").all();
  for (const fold of folds) await fold.click();
  await checkScreen(page, `admin-person-open-${name}`, text);
  await expect(page.locator(".pf-products")).toBeVisible();
  await checkScreen(page, `person-edit-${name}`, text);
  for (const group of ["roles", "leads"]) {
    await page.goto(`/admin/people?group=${group}`);
    await expect(page.locator(".pl-group h2").first()).toBeVisible();
    await expect(page.locator("[data-person]").first()).toBeVisible();
    await checkScreen(page, `people-${group}-${name}`, text);
  }
}

async function checkRoles(page: Page, name: string, text: number): Promise<void> {
  await page.goto("/admin/roles");
  await checkScreen(page, `admin-roles-${name}`, text);
  const paths = await page
    .locator(".rl-table td:first-child a")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  expect(paths.length).toBeGreaterThan(0);
  for (const [index, path] of paths.entries()) {
    await page.goto(path);
    await ready(page);
    await page.locator(".rl-tphead").first().click();
    await expect(page.locator(".rl-tbody").first()).toBeVisible();
    await checkScreen(page, `role-${String(index + 1)}-${name}`, text);
  }
}

for (const { name, width, text } of SCREENS) {
  test(`every screen fits ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/sign-in");
    await checkScreen(page, `sign-in-${name}`, text);
    await signInAs(page, "Анна Берёзова");
    await checkScreen(page, `self-${name}`, text);
    await page.goto("/my/card");
    await checkScreen(page, `self-card-${name}`, text);
    await page.goto("/my/journal");
    await checkScreen(page, `self-journal-${name}`, text);
    await signInAsAnother(page, "Виктор Озеров");
    await page.goto("/group");
    await checkScreen(page, `group-${name}`, text);
    await openRating(page, "Мария Снегова");
    await checkScreen(page, `lead-${name}`, text);
    await signInAsAnother(page, "Нина Полевая");
    await checkScreen(page, `admin-period-${name}`, text);
    await checkPeople(page, name, text);
    await checkRoles(page, name, text);
    await checkDirectories(page, name, text);
  });
}

async function checkDirectories(page: Page, name: string, text: number): Promise<void> {
  await page.goto("/admin/dictionaries");
  await checkScreen(page, `admin-dictionaries-${name}`, text);
  await page.goto("/admin/dictionaries/jobs");
  await checkScreen(page, `admin-jobs-${name}`, text);
  await page.goto("/admin/dictionaries/grades");
  await checkScreen(page, `admin-grades-${name}`, text);
  await page.goto("/admin/teams");
  await checkScreen(page, `admin-teams-${name}`, text);
  await page.goto("/admin/dictionaries");
  await page.getByText("Вернуть удалённое", { exact: true }).click();
  await expect(page.locator("#deleted")).toHaveAttribute("open", "");
  await expect(page).toHaveURL(/\/admin\/dictionaries$/u);
  await checkScreen(page, `admin-deleted-${name}`, text);
  await page.goto("/admin/analysis");
  await checkScreen(page, `admin-analysis-${name}`, text);
  await openAnalysis(page, "Анна Берёзова");
  await expect(page.getByRole("heading", { level: 2, name: "Анна Берёзова" })).toBeVisible();
  await checkScreen(page, `admin-analysis-person-${name}`, text);
  await page.goto("/admin/journal");
  await checkScreen(page, `admin-journal-${name}`, text);
}

async function openTopics(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "Темы", exact: true }).click();
  return page.getByRole("dialog");
}

test("a topic is found in the panel and the canvas jumps to it on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  // The one whose sheet is still open for rating; a sent sheet has nothing to rate.
  await signInAs(page, "Денис Полянский");
  const panel = await openTopics(page);
  const topics = panel.getByRole("navigation", { name: "Темы" }).getByRole("button");
  expect(await topics.count()).toBeGreaterThan(1);
  await page.screenshot({ path: `${SHOTS}/topics-360.png`, animations: "disabled" });
  const found = topics.filter({ hasText: /^Базы данных/u }).first();
  await expect(found).toBeVisible();
  await found.click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator("section[data-topic='Базы данных']")).toBeInViewport();
  // Escape from the open panel gives the focus back to the button that had opened it.
  const button = page.getByRole("button", { name: "Темы", exact: true });
  await button.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button).toBeFocused();
});

/**
The head of the sheet is the only part that sticks to the top; on a phone it stays under 180 px,
nothing but the canvas follows it, and the name of the app is never cut short with an ellipsis.
*/
test("on a phone the stuck head stays under 180 px and the first skill stands under it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs(page, "Денис Полянский");
  const head = page.locator("section.shead");
  await expect(head).toHaveCSS("position", "sticky");
  const firstSkill = page.locator(".sk1").first();
  await expect(firstSkill).toBeInViewport();
  await page.mouse.wheel(0, 2000);
  const box = await head.boundingBox();
  const height = box?.height ?? 0;
  expect(height).toBeGreaterThan(0);
  expect(height).toBeLessThanOrEqual(180);
  const brand = page.locator(".band .brand");
  const cut = await brand.evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(cut, "the name of the app is cut short").toBeLessThanOrEqual(0);
});

/**
The panel of topics opens from the head; at any size of text it stays in the window, stands
above nothing the person needs, and lets the last topic be reached by its own scroll.
*/
for (const text of [100, 160]) {
  test(`the panel of topics stays in the window at 360 px with the font at ${String(text)} %`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await signInAs(page, "Денис Полянский");
    await page.addStyleTag({ content: `html { font-size: ${String(text)}% }` });
    const panel = await openTopics(page);
    const box = await panel.boundingBox();
    const left = box?.x ?? -1;
    const right = left + (box?.width ?? 0);
    expect(left, "the panel sticks out to the left").toBeGreaterThanOrEqual(0);
    expect(right, "the panel sticks out to the right").toBeLessThanOrEqual(360);
    const bottom = (box?.y ?? 0) + (box?.height ?? 0);
    expect(bottom, "the panel goes under the window").toBeLessThanOrEqual(800);
    // The panel scrolls inside itself, so the last topic is reachable without moving the sheet.
    const last = panel.getByRole("navigation", { name: "Темы" }).getByRole("button").last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 0.99 });
    await expect(panel).toBeVisible();
  });
}

test("at 360 with the font at 160 % only the head and the bottom bar stick", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs(page, "Денис Полянский");
  await page.mouse.wheel(0, 2000);
  await page.addStyleTag({ content: "html { font-size: 160% }" });
  await expect(page.locator(".sfoot")).toHaveCSS("position", "fixed");
  const head = page.locator("section.shead");
  await expect(head).toHaveCSS("position", "sticky");
  /*
  At the enlarged text the buttons of the head take a second row, which the owner allowed; the
  stuck part still stays well under a third of the 800 px window.
  */
  const box = await head.boundingBox();
  expect(
    box?.height ?? 0,
    "the stuck head grew past two button rows with large text",
  ).toBeLessThanOrEqual(260);
  // On a phone the dark axis of the whole sheet is an ordinary row: it scrolls with the canvas.
  await expect(page.locator(".row.all").first()).toHaveCSS("position", "static");
  await expect(page.locator(".sfoot .acts .btn").first()).toBeInViewport({ ratio: 1 });
});

/**
The sections menu folds under one button on a phone; opened, it shows the lit section also with
the larger text.
*/
const MENU_SCREENS = [
  { person: "Нина Полевая", path: "/admin/analysis", section: "Анализ" },
  { person: "Нина Полевая", path: "/admin/dictionaries", section: "Справочники" },
  { person: "Нина Полевая", path: "/admin/journal", section: "Журнал" },
  { person: "Нина Полевая", path: "/admin/deleted", section: "Справочники" },
  { person: "Виктор Озеров", path: "/group", section: "Моя команда" },
];

for (const { person, path, section } of MENU_SCREENS) {
  test(`on a phone the menu shows the lit section «${section}» on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await signInAs(page, person);
    await page.goto(path);
    await page.getByRole("button", { name: "Меню" }).click();
    const lit = page.getByRole("navigation", { name: "Разделы" }).locator("[aria-current]");
    await expect(lit).toHaveText(section);
    await expect(lit).toBeInViewport({ ratio: 1 });
    await page.addStyleTag({ content: "html { font-size: 160% }" });
    await expect(lit).toBeInViewport({ ratio: 1 });
  });
}

test("the person signs out from the head", async ({ page }) => {
  await signInAs(page, "Анна Берёзова");
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(page).toHaveURL(/sign-in/u);
  await page.goto("/my/rating");
  await ready(page);
  await expect(page).toHaveURL(/sign-in/u);
});

async function signInAsAnother(page: Page, name: string): Promise<void> {
  await page.context().clearCookies();
  await signInAs(page, name);
}

test("an unfinished sheet fits 360 with large text", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs(page, "Денис Полянский");
  await openAllTopics(page);
  await expect(page.locator(".sfoot").getByRole("link", { name: "История" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Отправить", exact: true })).toHaveCount(0);
  await check(page, "self-edit-360-large", 160);
  await signInAsAnother(page, "Виктор Озеров");
  await openRating(page, "Ольга Ключева");
  await openAllTopics(page);
  // A preceding send can put the first editable blank below the fold: scroll before opening.
  // The enlarged text stands for the interaction too.
  await page.addStyleTag({ content: "html { font-size: 160% }" });
  const blank = page.locator(".sk1:not(.done)").first();
  await expect(blank.getByRole("radio").first()).toBeEnabled();
  const hint = blank.locator(".nr");
  await hint.scrollIntoViewIfNeeded();
  await expect(hint).toBeInViewport();
  await hint.click();
  const skill = page.locator(".skill-details");
  await expect(skill.getByText("Оценки не будет, нужна причина.")).toBeVisible();
  const refuse = skill.getByRole("button", { name: /^Не могу оценить/u });
  await expect(refuse).toBeVisible();
  // A previous run may have saved a refusal without a reason. It still counts as unfinished.
  if ((await refuse.getAttribute("aria-pressed")) === "true") await refuse.click();
  await expect(refuse).toHaveAttribute("aria-pressed", "false");
  await refuse.click();
  await expect(skill.getByRole("textbox", { name: "Почему не можете оценить" })).toBeVisible();
  await check(page, "lead-edit-360-large", 160);
  await page.keyboard.press("Escape");
  await hint.click();
  await expect(refuse).toHaveAttribute("aria-pressed", "true");
  await refuse.click();
  await expect(refuse).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".sfoot .save")).toHaveText("Сохранено");
});

test("the final skill stays above the fixed bar at every required width", async ({ page }) => {
  await signInAs(page, "Денис Полянский");
  await page.goto("/my/rating");
  await ready(page);
  const reduced = await page
    .locator("html")
    .evaluate(
      (root) =>
        root.ownerDocument.defaultView?.matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  expect(reduced).toBe(true);
  await openAllTopics(page);
  await expect(page.locator(".sk1").first()).toBeVisible();
  const last = page.locator(".sk1").last();
  const dock = page.locator(".sfoot");
  for (const width of [360, 768, 1200, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.locator("html").evaluate((root) => {
      root.ownerDocument.defaultView?.scrollTo(0, root.ownerDocument.body.scrollHeight);
    });
    await expect(last).toBeInViewport({ ratio: 0.99 });
    await expect(dock).toBeInViewport({ ratio: 0.99 });
    await expect(async () => {
      const row = await last.boundingBox();
      const bar = await dock.boundingBox();
      expect(row, "the last skill has a box").not.toBeNull();
      expect(bar, "the fixed bar has a box").not.toBeNull();
      expect(
        (row?.y ?? 0) + (row?.height ?? 0),
        `last skill beneath the bar at ${String(width)} px`,
      ).toBeLessThanOrEqual(bar?.y ?? 0);
    }).toPass();
  }
});

for (const [person, path] of [
  ["Нина Полевая", "/admin/person/nina-polevaya"],
  ["Денис Полянский", "/my/card"],
] as const) {
  test(`the name opens ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await signInAs(page, person);
    await page.getByRole("button", { name: "Меню" }).click();
    const link = page.locator(".me").getByRole("link");
    await expect(link).toHaveAttribute("href", path);
    const box = await link.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: `.artifacts/small/name-${path.split("/").at(-1) ?? ""}.png` });
    await link.click();
    await expect(page).toHaveURL(path);
  });
}

test("cancel and Escape keep every answer and the first row in place", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs(page, "Денис Полянский");
  await page.goto("/my/rating");
  await ready(page);
  await openAllTopics(page);
  await page.context().setOffline(true);
  const clear = page.getByRole("button", { name: "Очистить всё" });
  const cancel = page.getByRole("button", { name: "Отмена", exact: true });
  const done = page.locator(".sk1.done");
  const count = await done.count();
  const first = page.locator(".sk1").first();
  await clear.scrollIntoViewIfNeeded();
  const before = await first.boundingBox();
  await clear.click();
  await expect(cancel).toBeFocused();
  const question = new RegExp(`Очистить ${String(count)} ответ`, "u");
  await expect(page.getByText(question)).toBeVisible();
  expect(await first.boundingBox()).toEqual(before);
  await page.screenshot({ path: ".artifacts/small/clear-360.png" });
  await cancel.click();
  await expect(clear).toBeFocused();
  await clear.click();
  await page.keyboard.press("Escape");
  await expect(clear).toBeFocused();
  await expect(done).toHaveCount(count);
  await clear.click();
  await page.getByRole("button", { name: "Очистить", exact: true }).click();
  await expect(done).toHaveCount(0);
  await page.locator(".word").getByRole("button", { name: "Отменить" }).click();
  await expect(done).toHaveCount(count);
});

test("analysis menu aligns with people at 360 and 160 percent", async ({ page }, info) => {
  await checkAnalysisMenu(page, info);
});
