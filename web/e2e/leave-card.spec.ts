import { expect, type Locator, type Page, test } from "@playwright/test";

import { openCard, pathOf, ready, signInAs } from "./steps.fixtures.ts";

const ADMIN = "Нина Полевая";
const PERSON = "Ольга Ключева";
const TYPED = "Ольга Черновая";
const QUESTION = "Изменения не сохранены. Уйти без сохранения?";
const PEOPLE = /\/admin\/people$/u;
const ANALYSIS = /\/admin\/analysis/u;

async function open(page: Page): Promise<string> {
  await openCard(page, PERSON);
  await ready(page);
  return pathOf(page);
}

async function openTyped(page: Page): Promise<string> {
  await signInAs(page, ADMIN);
  const card = await open(page);
  await typeName(page, TYPED);
  return card;
}

function nameField(page: Page): Locator {
  return page.getByLabel("Имя", { exact: true });
}

async function typeName(page: Page, name: string): Promise<void> {
  await nameField(page).fill(name);
}

function questionOf(page: Page): Locator {
  return page.getByRole("group", { name: QUESTION });
}

async function answer(page: Page, button: "Остаться" | "Уйти"): Promise<void> {
  await questionOf(page).getByRole("button", { name: button }).click();
}

/**
The question stands, and the address and the typed words are those of the card.
*/
async function expectHeld(page: Page, card: string): Promise<void> {
  await expect(questionOf(page)).toBeInViewport();
  await expect.poll(() => pathOf(page)).toBe(card);
  await expect(nameField(page)).toHaveValue(TYPED);
}

async function expectStayed(page: Page, card: string): Promise<void> {
  await answer(page, "Остаться");
  await expect(questionOf(page)).toHaveCount(0);
  expect(pathOf(page)).toBe(card);
  await expect(nameField(page)).toHaveValue(TYPED);
}

async function follow(page: Page, link: string): Promise<void> {
  await page.getByRole("navigation", { name: "Разделы" }).getByRole("link", { name: link }).click();
}

test("leaving a changed card is asked about, and nothing typed is lost", async ({ page }) => {
  const card = await openTyped(page);
  await page.getByRole("link", { name: "← Все люди" }).click();
  await expectHeld(page, card);
  await expectStayed(page, card);
  await follow(page, "Анализ");
  expect(pathOf(page)).toBe(card);
  await answer(page, "Уйти");
  await expect(page).toHaveURL(ANALYSIS);
});

test("on a phone the menu folds away when the question appears", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const card = await openTyped(page);
  const menu = page.locator(".burger");
  await menu.click();
  await follow(page, "Анализ");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expectHeld(page, card);
  await answer(page, "Уйти");
  await expect(page).toHaveURL(ANALYSIS);
});

for (const width of [360, 1440]) {
  test(`back from a changed card asks in place at ${String(width)} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    const card = await openTyped(page);
    await page.goBack();
    await expectHeld(page, card);
    await expectStayed(page, card);
    await page.goBack();
    await expectHeld(page, card);
    await answer(page, "Уйти");
    await expect(page).toHaveURL(PEOPLE);
    await expect(questionOf(page)).toHaveCount(0);
  });
}

test("back still asks after a sign-in link refreshes the edited card", async ({ page }) => {
  const card = await openTyped(page);
  const refresh = page.waitForResponse(
    (reply) =>
      new URL(reply.url()).pathname === card &&
      reply.headers()["content-type"]?.startsWith("text/x-component") === true,
  );
  await page.getByRole("button", { name: "Ссылка для входа" }).click();
  const response = await refresh;
  expect(await response.finished()).toBeNull();
  await expect(page.locator(".pf-address")).toBeVisible();
  await expect(nameField(page)).toBeEnabled();
  await page.goBack();
  await expectHeld(page, card);
  await expectStayed(page, card);
});

test("a link pressed after back and staying asks again", async ({ page }) => {
  const card = await openTyped(page);
  await page.goBack();
  await expectHeld(page, card);
  await expectStayed(page, card);
  await follow(page, "Анализ");
  await expectHeld(page, card);
});

async function cardWithHistory(page: Page): Promise<void> {
  await signInAs(page, ADMIN);
  await open(page);
  // Two steps inside the same document stand before the card.
  await follow(page, "Анализ");
  await expect(page).toHaveURL(ANALYSIS);
  await follow(page, "Люди");
  await expect(page).toHaveURL(PEOPLE);
  await page.getByRole("link", { name: PERSON, exact: true }).click();
  await expect(nameField(page)).toBeVisible();
}

test("two quick presses on back leave the card in place", async ({ page }) => {
  await cardWithHistory(page);
  await typeName(page, TYPED);
  const card = pathOf(page);
  await page.evaluate("history.back(); history.back()");
  await expectHeld(page, card);
  await expectStayed(page, card);
  await page.goBack();
  await answer(page, "Уйти");
  await expect(page).toHaveURL(PEOPLE);
  await expect(page.getByRole("heading", { level: 1, name: "Люди" })).toBeVisible();
});

test("two backs with forward history still leave for the people list", async ({ page }) => {
  await cardWithHistory(page);
  const card = pathOf(page);
  await follow(page, "Анализ");
  await expect(page).toHaveURL(ANALYSIS);
  await page.goBack();
  await typeName(page, TYPED);
  await page.evaluate("history.back(); history.back()");
  await expectHeld(page, card);
  await answer(page, "Уйти");
  await expect(page).toHaveURL(PEOPLE);
  await expect(page.getByRole("heading", { level: 1, name: "Люди" })).toBeVisible();
  await page.goForward();
  await expect.poll(() => pathOf(page)).toBe(card);
  await page.goForward();
  await expect(page).toHaveURL(ANALYSIS);
});

test("a step that leaves the card on the screen is asked about again", async ({ page }) => {
  await openTyped(page);
  // An entry of the same page: the router does not change the screen for it.
  await typeName(page, PERSON);
  await page.evaluate("location.hash = 'here'");
  await page.goBack();
  await typeName(page, TYPED);
  await page.goForward();
  await answer(page, "Уйти");
  await expect(page).toHaveURL(/#here$/u);
  await expect(nameField(page)).toHaveValue(TYPED);
  await follow(page, "Анализ");
  await expect(questionOf(page)).toBeInViewport();
  await answer(page, "Остаться");
  await page.goBack();
  await expect(questionOf(page)).toBeInViewport();
  await expect(page).toHaveURL(/#here$/u);
});

async function openWithForward(page: Page): Promise<string> {
  const card = await open(page);
  await follow(page, "Анализ");
  await expect(page).toHaveURL(ANALYSIS);
  await page.goBack();
  await expect(page.locator("main .pf-form")).toBeVisible();
  return card;
}

test("forward from a changed card asks too", async ({ page }) => {
  await signInAs(page, ADMIN);
  const card = await openWithForward(page);
  await typeName(page, TYPED);
  await page.goForward();
  await expectHeld(page, card);
  await expectStayed(page, card);
  // The history is as it was: forward still leads where it led.
  await page.goForward();
  await answer(page, "Уйти");
  await expect(page).toHaveURL(ANALYSIS);
});

/**
Sample the guard at the end of the input turn. Even if the next Playwright command arrives late,
a guard installed in a later task cannot change the recorded answer. No real reload is requested.
*/
async function watchFirstInput(field: Locator): Promise<void> {
  await field.evaluate((element) => {
    const sample = (): void => {
      const probe = new Event("beforeunload", { cancelable: true });
      globalThis.dispatchEvent(probe);
      element.toggleAttribute("data-held-on-input", probe.defaultPrevented);
    };
    const onInput = (): void => {
      queueMicrotask(sample);
    };
    globalThis.addEventListener("input", onInput, { once: true });
  });
}

async function tryClosing(page: Page): Promise<void> {
  const [dialog] = await Promise.all([
    page.waitForEvent("dialog"),
    page.close({ runBeforeUnload: true }),
  ]);
  await dialog.dismiss();
  expect(dialog.type()).toBe("beforeunload");
}

const WAYS = [
  { way: "forward", leave: (page: Page) => page.goForward() },
  { way: "back", leave: (page: Page) => page.goBack() },
  { way: "menu", leave: (page: Page) => follow(page, "Анализ") },
  { way: "close", leave: tryClosing },
] as const;

for (const { way, leave } of WAYS) {
  test(`a slow browser holds the card immediately after input: ${way}`, async ({ page }) => {
    await signInAs(page, ADMIN);
    const card = way === "forward" ? await openWithForward(page) : await open(page);
    const field = nameField(page);
    // Closing a tab can only show a question after a real user gesture.
    await field.click();
    await watchFirstInput(field);
    const session = await page.context().newCDPSession(page);
    try {
      await session.send("Emulation.setCPUThrottlingRate", { rate: 6 });
      await field.fill(TYPED);
      await leave(page);
    } finally {
      if (!page.isClosed()) await session.detach();
    }
    if (way === "close") {
      expect(pathOf(page)).toBe(card);
      await expect(field).toHaveValue(TYPED);
    } else {
      await expectHeld(page, card);
      await expectStayed(page, card);
    }
    await expect(field).toHaveAttribute("data-held-on-input", "");
  });
}

test("an unchanged card is left at once, and cancel adds no step back", async ({ page }) => {
  await signInAs(page, ADMIN);
  const card = await open(page);
  await page.goBack();
  await expect(page).toHaveURL(PEOPLE);
  await open(page);
  await typeName(page, TYPED);
  await page.getByRole("button", { name: "Отмена" }).click();
  await expect(page).toHaveURL(PEOPLE);
  await page.goBack();
  await expect.poll(() => pathOf(page)).toBe(card);
  await page.goBack();
  await expect(page).toHaveURL(PEOPLE);
  await open(page);
  await page.getByRole("link", { name: "← Все люди" }).click();
  await expect(page).toHaveURL(PEOPLE);
});

test("after a save one step back is the card again", async ({ page }) => {
  await signInAs(page, ADMIN);
  const card = await open(page);
  const save = async (name: string): Promise<void> => {
    await typeName(page, name);
    await page.getByRole("button", { name: "Сохранить" }).click();
    await expect(page).toHaveURL(PEOPLE);
  };
  await save(TYPED);
  await page.goBack();
  await expect.poll(() => pathOf(page)).toBe(card);
  await page.goBack();
  await expect(page).toHaveURL(PEOPLE);
  // The other specs know the person by the name.
  await openCard(page, TYPED);
  await save(PERSON);
});
