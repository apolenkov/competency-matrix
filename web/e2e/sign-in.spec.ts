// The first page, the sign-in with a password and the one-time link, as people meet them.
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { expect, type Page, test } from "@playwright/test";

import {
  fromOwnAddress,
  journalOf,
  openCard,
  pathOf,
  pickPerson,
  ready,
  signInAs,
} from "./steps.fixtures.ts";

const SHOTS = new URL("../../.artifacts/shots", import.meta.url).pathname;
const CLIENT_FILES =
  process.env.MATRIX_CLIENT_FILES ?? new URL("../.next/static", import.meta.url).pathname;
const ADMIN = "Нина Полевая";
/**
Nobody signs in as this person in the other checks, so a new password hurts none of them.
*/
const NEWCOMER = "Павел Рощин";
const LINK_MADE = "создана ссылка для входа";
const WRONG = "Почта или пароль не подошли.";
const LOCKED = "Слишком много попыток, попробуйте позже";
const DEAD = "Срок ссылки вышел или она уже использована. Попросите у администратора новую ссылку.";
const SCREENS = [
  { name: "1440", width: 1440, text: 100 },
  { name: "360", width: 360, text: 100 },
  { name: "360-large", width: 360, text: 160 },
];

async function openSignIn(page: Page): Promise<void> {
  await fromOwnAddress(page);
  await page.goto("/sign-in");
}

/**
The text of every error on the page: one at most.
*/
async function expectError(page: Page, text: string): Promise<void> {
  await expect(page.locator(".lc-err span")).toHaveText([text]);
  await expect(page.locator(".lc-err svg")).toBeVisible();
}

async function enter(page: Page, email: string, password: string): Promise<number> {
  // The fields are read at the press, but the press is heard only once the page has come alive.
  await expect(async () => {
    await page.getByLabel("Почта").fill("");
    await page.getByRole("button", { name: "Войти", exact: true }).click();
    await expect(page.locator(".lc-err span")).toHaveText(["Введите почту."], { timeout: 500 });
  }).toPass();
  await page.getByLabel("Почта").fill(email);
  await page.getByLabel("Пароль", { exact: true }).fill(password);
  const answer = page.waitForResponse("**/auth/password");
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  const response = await answer;
  return response.status();
}

async function enlarge(page: Page, text: number): Promise<void> {
  await page.addStyleTag({ content: `html { font-size: ${String(text)}% }` });
}

/**
On a phone the card takes the whole width between equal margins, and the words under it stand apart.
*/
async function expectCardInPlace(page: Page, name: string): Promise<void> {
  const card = await page.locator(".lc-card").boundingBox();
  if (card === null) return;
  const width = page.viewportSize()?.width;
  if (width !== 360) return;
  expect.soft(width - card.x - card.width, `${name} is off the middle`).toBeCloseTo(card.x, 0);
  expect.soft(card.x, `${name} is squeezed`).toBeLessThan(30);
  const lead = page.locator(".lc-lead");
  if ((await lead.count()) === 0) return;
  const caption = await page.locator(".lc-hov").boundingBox();
  const months = await page.locator(".lc-when").boundingBox();
  const isApart =
    caption !== null &&
    months !== null &&
    (caption.x + caption.width <= months.x || caption.y + caption.height <= months.y);
  expect.soft(isApart, `${name}: the caption runs under the months`).toBe(true);
  const words = await lead.boundingBox();
  const gap = (words?.y ?? 0) - card.y - card.height;
  expect.soft(gap, `${name} has no room under the card`).toBeGreaterThanOrEqual(16);
}

/**
Nothing is wider than the screen, and the parts of the card keep 8 px between them.
*/
async function shoot(page: Page, name: string): Promise<void> {
  const overflow = await page
    .locator("html")
    .evaluate((root) => root.scrollWidth - root.ownerDocument.body.clientWidth);
  expect.soft(overflow, `${name} is wider than the screen`).toBeLessThanOrEqual(0);
  const gaps = await page.locator(".lc-card").evaluateAll((cards) =>
    cards.flatMap((card) => {
      const boxes = [...card.querySelectorAll("h1, h2, .lc-train, label, .lc-box, .btn, .lc-foot")]
        .filter((element) => element.closest(".lc-train") === null || element.matches(".lc-train"))
        .map((element) => element.getBoundingClientRect());
      return boxes.slice(1).map((box, index) => box.top - (boxes[index]?.bottom ?? 0));
    }),
  );
  for (const gap of gaps) expect.soft(gap, `${name} is crowded`).toBeGreaterThanOrEqual(7.5);
  if ((await page.locator(".lc-card").count()) > 0) await expectCardInPlace(page, name);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" });
  await page.screenshot({
    path: `${SHOTS}/${name}-whole.png`,
    animations: "disabled",
    fullPage: true,
  });
}

test("the first visit shows the meaning and an empty form", async ({ page }) => {
  await openSignIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Всё, что вы умеете/u);
  await expect(page.getByLabel("Почта")).toHaveValue("");
  await expect(page.getByLabel("Пароль", { exact: true })).toHaveValue("");
  // The invented people stand in the one training list and nowhere else.
  await page.locator(".lc-train").evaluate((list) => {
    list.remove();
  });
  const text = await page.locator("body").innerText();
  for (const name of [ADMIN, NEWCOMER, "Виктор Озеров"]) expect(text).not.toContain(name);
});

for (const { name, width, text } of SCREENS) {
  test(`the first page and its states at ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openSignIn(page);
    await enlarge(page, text);
    if (text === 100) {
      await expect(page.getByLabel("Почта")).toBeInViewport({ ratio: 1 });
      await expect(page.getByLabel("Пароль", { exact: true })).toBeInViewport({ ratio: 1 });
      const button = page.getByRole("button", { name: "Войти", exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
    }
    await shoot(page, `sign-in-empty-${name}`);
    const before = await page.locator(".lc-card").boundingBox();
    // A new address each time: wrong passwords add up for a day, also when an application is checked twice.
    const nobody = `nobody-${randomUUID().slice(0, 4)}@example.test`;
    expect(await enter(page, nobody, "training-wrong")).toBe(401);
    await expectError(page, WRONG);
    const after = await page.locator(".lc-card").boundingBox();
    expect(after?.height, "an error moves the card").toBe(before?.height);
    await shoot(page, `sign-in-error-${name}`);
    await pickPerson(page, ADMIN);
    await expect(page.locator(".lc-err span")).toHaveCount(0);
    await shoot(page, `sign-in-picked-${name}`);
    await page.getByLabel("Учебный вход, люди выдуманы").click();
    const option = page.locator(".lc-train option", { hasText: ADMIN });
    await expect(option).toBeInViewport({ ratio: 1 });
    await shoot(page, `sign-in-list-${name}`);
  });
}

test("the list fills the fields and the ordinary button signs in", async ({ page }) => {
  await openSignIn(page);
  await pickPerson(page, "Виктор Озеров");
  await expect(page).toHaveURL(/sign-in/u);
  await expect(page.getByLabel("Почта")).toHaveValue("viktor-ozerov@example.test");
  await expect(page.getByLabel("Пароль", { exact: true })).not.toHaveValue("");
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL(/\/group$/u);
});

test("one error stands at a time and goes away when the person types", async ({ page }) => {
  await openSignIn(page);
  expect(await enter(page, "nina-polevaya@example.test", "training-wrong")).toBe(401);
  await expectError(page, WRONG);
  await page.getByLabel("Пароль", { exact: true }).fill("");
  await expect(page.locator(".lc-err span")).toHaveCount(0);
  await expect(page.getByLabel("Почта")).toHaveValue("nina-polevaya@example.test");
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expectError(page, "Введите пароль.");
});

test("after five wrong passwords the page asks to wait", async ({ page }) => {
  await openSignIn(page);
  const email = `${randomUUID()}@example.test`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    expect(await enter(page, email, "training-wrong")).toBe(401);
  }
  expect(await enter(page, email, "training-wrong")).toBe(429);
  await expectError(page, LOCKED);
});

test("the administrator gives a link, the person names a password and signs in", async ({
  page,
  browser,
}) => {
  await signInAs(page, ADMIN);
  const links = () => journalOf(page, LINK_MADE, NEWCOMER);
  const made = await links();
  const before = await made.count();
  await openCard(page, NEWCOMER);
  await page.getByRole("button", { name: "Ссылка для входа" }).click();
  const address = await page.locator(".pf-address").innerText();
  expect(address).toMatch(/\/sign-in\/password#[-\w]{43}$/u);
  await expect(await links()).toHaveCount(before + 1);
  for (const { name, width, text } of SCREENS) {
    await page.setViewportSize({ width, height: 800 });
    await enlarge(page, text);
    await shoot(page, `person-link-${name}`);
  }

  const context = await browser.newContext();
  const person = await context.newPage();
  const sent: string[] = [];
  person.on("request", (request) => {
    sent.push(request.url(), request.headers().referer ?? "");
  });
  const first = await person.goto(address);
  expect(first?.headers()["referrer-policy"]).toBe("no-referrer");
  const field = person.getByLabel("Новый пароль");
  await expect(field).toBeVisible();
  await field.fill("коротко");
  await person.getByRole("button", { name: "Сохранить пароль" }).click();
  await expectError(person, "От 12 до 128 знаков, сейчас 7.");
  for (const { name, width, text } of SCREENS) {
    await person.setViewportSize({ width, height: 800 });
    await enlarge(person, text);
    await shoot(person, `new-password-${name}`);
  }
  const password = `training-${randomUUID()}`;
  await field.fill(password);
  await person.getByRole("button", { name: "Сохранить пароль" }).click();
  await expect(person.getByText("Пароль сохранён")).toBeVisible();
  const token = address.split("#", 2)[1] ?? "";
  expect(sent.filter((url) => url.includes(token))).toEqual([]);

  await person.goto("/sign-in");
  await fromOwnAddress(person);
  expect(await enter(person, "pavel-roshchin@example.test", password)).toBe(204);
  await expect(person.locator(".who")).toContainText(NEWCOMER);
  await context.close();

  const later = await browser.newContext();
  const dead = await later.newPage();
  await dead.goto(address);
  await expect(dead.getByText(DEAD)).toBeVisible();
  for (const { name, width, text } of SCREENS) {
    await dead.setViewportSize({ width, height: 800 });
    await enlarge(dead, text);
    await shoot(dead, `link-dead-${name}`);
  }
  await dead.goto(`/sign-in/password#${"x".repeat(token.length)}`);
  await expect(dead.getByText(DEAD)).toBeVisible();
  await later.close();
});

test("the administrator changes the address of the mail, and the person only reads it", async ({
  page,
  browser,
}) => {
  await signInAs(page, ADMIN);
  const changes = () => journalOf(page, "почта изменена", "Ольга Ключева");
  const changed = await changes();
  const changedBefore = await changed.count();
  await openCard(page, "Ольга Ключева");
  const old = "olga-klyucheva@example.test";
  const mail = page.getByLabel("Почта");
  await expect(mail).toHaveValue(old);
  const change = async (email: string): Promise<void> => {
    await mail.fill(email);
    await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  };
  await change("nina-polevaya@example.test");
  await expect(page.getByText("Эта почта уже есть у другого человека")).toBeVisible();
  for (const { name, width, text } of SCREENS) {
    await page.setViewportSize({ width, height: 800 });
    await enlarge(page, text);
    await shoot(page, `person-email-${name}`);
  }
  // The refusal keeps the form; a save leads back to the list.
  for (const email of ["Olga.New@example.test", old]) {
    await change(email);
    await expect(page).toHaveURL(/\/admin\/people$/u);
    await openCard(page, "Ольга Ключева");
    await expect(mail).toHaveValue(email.toLowerCase());
  }
  await expect(await changes()).toHaveCount(changedBefore + 2);

  const context = await browser.newContext();
  const own = await context.newPage();
  await signInAs(own, "Ольга Ключева");
  await own.goto("/my/card");
  await ready(own);
  await expect(own.getByRole("region", { name: "Ольга Ключева" })).toContainText(old);
  await expect(own.getByRole("textbox")).toHaveCount(0);
  await context.close();
});

test("a new address of one's own is asked about before it is saved", async ({ page }) => {
  await signInAs(page, ADMIN);
  await openCard(page, ADMIN);
  await page.getByLabel("Почта").fill("nina-new@example.test");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  const ask = page.getByRole("group", { name: /nina-new@example\.test. Адрес верный\?$/u });
  await expect(ask).toBeVisible();
  for (const { name, width, text } of SCREENS) {
    await page.setViewportSize({ width, height: 800 });
    await enlarge(page, text);
    await ask.scrollIntoViewIfNeeded();
    const spill = await ask.evaluate((box) => box.scrollWidth - box.clientWidth);
    expect.soft(spill, `${name}: the question is wider than its box`).toBeLessThanOrEqual(0);
    await shoot(page, `own-email-${name}`);
  }
  await ask.getByRole("button", { name: "Отмена" }).click();
  await expect(ask).toHaveCount(0);
  await page.getByRole("button", { name: "Отмена" }).click();
  await openCard(page, ADMIN);
  await expect(page.getByLabel("Почта")).toHaveValue("nina-polevaya@example.test");
});

test("the files of the browser hold no training person", async () => {
  const names = await readdir(CLIENT_FILES, { recursive: true });
  const scripts = names.filter((name) => name.endsWith(".js"));
  expect(scripts.length).toBeGreaterThan(0);
  for (const name of scripts) {
    const text = await readFile(path.join(CLIENT_FILES, name), "utf8");
    expect(text, name).not.toMatch(/example\.test|training-|nina-|Полевая/u);
  }
});

/**
Signs in on the page that is open, without going to the sign-in page by its own address.
*/
async function signInHere(page: Page, name: string): Promise<void> {
  await pickPerson(page, name);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).not.toHaveURL(/sign-in/u);
}

test("an administrator comes back to the opened page with its filters", async ({ page }) => {
  await fromOwnAddress(page);
  const asked = "/admin/people?lead=viktor-ozerov&person=olga-klyucheva";
  await page.goto(asked);
  await expect(page).toHaveURL(/\/sign-in\?from=/u);
  await signInHere(page, ADMIN);
  expect(pathOf(page)).toBe(asked);
  await expect(page.getByRole("heading", { level: 1, name: "Люди" })).toBeVisible();
  // Whoever is signed in already goes there at once, and by the same rules.
  await page.goto(`/sign-in?from=${encodeURIComponent("/admin/roles")}`);
  await expect(page).toHaveURL(/\/admin\/roles$/u);
  await page.goto(`/sign-in?from=${encodeURIComponent("//evil.example.test")}`);
  await expect(page).toHaveURL(/\/admin$/u);
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(page).toHaveURL(/\/sign-in$/u);
});

test("a session that has run out brings the person back to the same page", async ({ page }) => {
  await signInAs(page, "Ольга Ключева");
  await page.context().clearCookies();
  await page.goto("/my/card");
  await expect(page).toHaveURL(/\/sign-in/u);
  expect(pathOf(page)).toBe(`/sign-in?from=${encodeURIComponent("/my/card")}`);
  await signInHere(page, "Ольга Ключева");
  expect(pathOf(page)).toBe("/my/card");
});

test("a cookie of no live session opens nothing and leads back to the same page", async ({
  page,
}) => {
  await signInAs(page, "Ольга Ключева");
  const cookies = await page.context().cookies();
  await page.context().addCookies(cookies.map((cookie) => ({ ...cookie, value: randomUUID() })));
  await page.goto("/my/card");
  await expect(page).toHaveURL(/\/sign-in/u);
  await expect(page.getByText("Ольга Ключева", { exact: true })).toHaveCount(0);
  expect(pathOf(page)).toBe(`/sign-in?from=${encodeURIComponent("/my/card")}`);
  await signInHere(page, "Ольга Ключева");
  expect(pathOf(page)).toBe("/my/card");
});

test("a tech lead who opened a page of the administrator lands on their team", async ({ page }) => {
  await fromOwnAddress(page);
  await page.goto("/admin/people");
  await signInHere(page, "Виктор Озеров");
  await expect(page.getByRole("heading", { level: 1, name: "Моя команда" })).toBeVisible();
  expect(pathOf(page)).toBe("/group");
  await expect(page.getByText("только администратору")).toHaveCount(0);
});

test("an outside address in the link leads nowhere outside", async ({ page, baseURL }) => {
  if (baseURL === undefined) throw new Error("Missing Playwright baseURL");
  await fromOwnAddress(page);
  for (const from of [
    "//evil.example.test",
    String.raw`/\evil.example.test`,
    "https://evil.example.test",
  ]) {
    await page.context().clearCookies();
    await page.goto(`/sign-in?from=${encodeURIComponent(from)}`);
    await signInHere(page, ADMIN);
    await expect(page).toHaveURL(`${baseURL}/admin`);
  }
});

test("the opened address is told by the server, not by the header of the browser", async ({
  request,
}) => {
  for (const [path, back] of [
    ["/admin/people?lead=a", "%2Fadmin%2Fpeople%3Flead%3Da"],
    ["/my/rating", "%2Fmy%2Frating"],
    ["/group", "%2Fgroup"],
  ] as const) {
    const response = await request.get(path, {
      headers: { "x-matrix-opened": "/admin/journal" },
      maxRedirects: 0,
    });
    expect(response.headers().location).toBe(`/sign-in?from=${back}`);
  }
});
