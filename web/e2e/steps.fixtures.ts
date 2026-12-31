import { randomInt } from "node:crypto";

import { expect, type Locator, type Page, type Response } from "@playwright/test";

const BYTE = 256;
const SIGN_IN = "**/auth/password";
// The skeleton draws a head of the same class; only the head of the real sheet is a section.
const SHEET_HEAD = "section.shead";

/**
The loading skeleton stands on the screen while its data streams; until it is gone the page
holds two bands, two heads and rows that are not the screen's. Screens measured must be
measured ready: this waits for the skeleton to leave.
*/
export async function ready(page: Page): Promise<void> {
  await expect(page.locator(".sk")).toHaveCount(0);
}

/**
Saving and taking answers start a new server component request after the local status changes.
Observe it before pressing the control and wait for the complete response, not just the headers.
*/
export async function withRatingRefresh(page: Page, press: () => Promise<void>): Promise<void> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (reply) =>
        new URL(reply.url()).pathname === "/my/rating" &&
        reply.request().method() === "GET" &&
        reply.headers()["content-type"]?.startsWith("text/x-component") === true,
    ),
    press(),
  ]);
  expect(response.ok()).toBe(true);
  expect(await response.finished()).toBeNull();
}

/**
An earlier key must not steal focus and put it back in the same frame. Observe each focus
event, since comparing only the active element at the start and end would miss that loop.
*/
async function focusMoves(root: HTMLElement | SVGElement): Promise<number[]> {
  const frame = root.ownerDocument.defaultView;
  if (frame === null) throw new Error("Missing sheet window");
  const active = root.ownerDocument.activeElement;
  const selector = ":scope .sk1:not(:focus-within) [role=radio]:enabled";
  const other = root.querySelector<HTMLElement>(selector);
  if (!other || !(active instanceof frame.HTMLElement)) throw new Error("Missing rating rows");
  const seen: Event[] = [];
  const record = (event: Event): void => {
    seen.push(event);
  };
  const next = (): Promise<number> =>
    new Promise<number>((resolve) => {
      frame.requestAnimationFrame(resolve);
    });
  root.addEventListener("focusin", record);
  try {
    await next();
    await next();
    const initial = seen.length;
    other.focus({ preventScroll: true });
    active.focus({ preventScroll: true });
    const immediate = seen.length;
    await next();
    await next();
    return [initial, immediate, seen.length];
  } finally {
    root.removeEventListener("focusin", record);
  }
}

export async function expectStableRatingFocus(page: Page): Promise<void> {
  // Only the two synchronous moves are allowed. Later animation frames must leave focus alone.
  expect(await page.locator("body").evaluate(focusMoves)).toEqual([0, 2, 2]);
}

/**
The checks sign in more often than one address may. This stands in for the proxy of a server, which names
the address of each person: every sign-in then comes from a place of its own.
*/
export async function fromOwnAddress(page: Page): Promise<void> {
  const address = ["10", randomInt(BYTE), randomInt(BYTE), randomInt(BYTE)].join(".");
  await page.unroute(SIGN_IN);
  await page.route(SIGN_IN, async (route) => {
    const headers = await route.request().allHeaders();
    await route.continue({ headers: { ...headers, "x-forwarded-for": address } });
  });
}

/**
The list fills the fields only once the page has come alive, so the choice is repeated until it does.
*/
export async function pickPerson(page: Page, name: string): Promise<void> {
  const list = page.getByLabel("Учебный вход, люди выдуманы");
  const value = await list.locator("option", { hasText: name }).getAttribute("value");
  await expect(async () => {
    await list.selectOption("");
    await list.selectOption(value);
    await expect(page.getByLabel("Почта")).toHaveValue(value ?? "", { timeout: 500 });
  }).toPass();
}

export async function signInAs(page: Page, name: string): Promise<void> {
  await fromOwnAddress(page);
  await page.goto("/sign-in");
  await pickPerson(page, name);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).not.toHaveURL(/sign-in/u);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // On a narrow screen the name stands inside the folded menu.
  await expect(page.locator(".who")).toContainText(name);
  await ready(page);
}

/**
The lines of the journal with this deed about this person, read in a tab of their own: the newest stands first.
*/
export async function journalOf(page: Page, deed: string, name: string): Promise<Locator> {
  const journal = await page.context().newPage();
  await journal.goto("/admin/journal");
  await ready(journal);
  const lines = journal.locator(".ad-log li");
  await expect(lines.first()).toBeVisible();
  return lines.filter({ hasText: deed }).filter({ hasText: name });
}

/**
The reviewer opens the rating of a person: a row of the group leads straight to the sheet of that
person, whose stuck head carries the same name as the row does.
*/
export async function openRating(page: Page, name: string): Promise<void> {
  await page.goto("/group");
  await page.locator(".li", { hasText: name }).click();
  // The row of the person is the sheet of the person: no card stands between them any more.
  await expect(page).toHaveURL(/\/group\/[^/]+\/rating$/u);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  await expect(page.locator(SHEET_HEAD)).toBeVisible();
  await ready(page);
}

/**
The sheet canvas opens every head by itself: a fold is the person's own choice, remembered in the
browser. A sheet that comes back folded opens back with one press of the button in the stuck head.
*/
export async function openAllTopics(page: Page): Promise<void> {
  // The click that led here may still be on its way: the head has to stand first.
  await expect(page.locator(SHEET_HEAD)).toBeVisible();
  await ready(page);
  const all = page.locator(SHEET_HEAD).getByRole("button", { name: "Развернуть всё" });
  if (await all.isVisible()) await all.click();
}

/**
The required skills are filled the same way for the reviewer and for the employee.
*/
export async function fillRequired(page: Page): Promise<void> {
  await openAllTopics(page);
  await fillHead(page.locator(".row.all"), 2);
  // The mass answer reaches the skills of the role; the rows outside it stay open.
  const groups = page.locator(".sheet .sk1:not(.opt)[role=radiogroup]");
  const chosen = groups.getByRole("radio", { checked: true });
  await expect(chosen).toHaveCount(await groups.count());
  await expect(page.locator(".sfoot .save")).toHaveText("Сохранено");
}

export async function answerAndSend(page: Page): Promise<void> {
  await fillRequired(page);
  const groups = page.locator(".sheet .sk1:not(.opt)[role=radiogroup]");
  await page.getByRole("button", { name: "Отправить" }).click();
  await expect(groups.getByRole("radio", { disabled: false })).toHaveCount(0);
}

/**
The analyst opens one person's analysis: the list of people stands on the screen at any width,
and the row of the person is a link whose label starts with the name.
*/
export async function openAnalysis(page: Page, name: string): Promise<void> {
  await page.getByRole("link", { name: new RegExp(`^${name}, `, "u") }).click();
  await expect(page.getByRole("region", { name: `Анализ: ${name}` })).toBeVisible();
  await ready(page);
}

const windows = new TextDecoder("windows-1252").decode(
  Uint8Array.from({ length: 256 }, (_, index) => index),
);

function fromWindows(text: string): string {
  const bytes = Uint8Array.from(text, (letter) => windows.indexOf(letter));
  return new TextDecoder().decode(bytes);
}

/**
A redirect has no body to read.
*/
async function textOf(response: Response): Promise<string> {
  try {
    const text = await response.text();
    // The browser reads page data without a charset as windows-1252; a check must see the letters.
    return response.headers()["content-type"]?.startsWith("text/x-component") === true
      ? `${text}\n${fromWindows(text)}`
      : text;
  } catch {
    return "";
  }
}

/**
Everything the browser receives from the application: pages, page data and answers.
*/
export function recordAnswers(page: Page): () => Promise<string> {
  const answers: Promise<string>[] = [];
  page.on("response", (response) => {
    const type = response.headers()["content-type"] ?? "";
    if (/html|json|text\/x-component/u.test(type)) {
      answers.push(textOf(response));
    }
  });
  return async () => {
    const texts = await Promise.all(answers);
    return texts.join("\n");
  };
}

/**
The server does the work once, and its answer never reaches the page.
*/
export async function loseReply(page: Page, request: string): Promise<void> {
  await page.route(
    `**/api/trpc/${request}*`,
    async (route) => {
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      await route.abort();
    },
    { times: 1 },
  );
}

/**
The administrator opens the card of a person from the list of people.
*/
export async function openCard(page: Page, name: string): Promise<void> {
  await page.goto("/admin/people");
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

export function pathOf(page: Page): string {
  const { pathname, search } = new URL(page.url());
  return `${pathname}${search}`;
}

export async function fillHead(head: Locator, value: number): Promise<void> {
  await head.locator(".mass").click();
  const dialog = head.page().getByRole("dialog", { name: /^Оценить (?:тему|группу)/u });
  await dialog.getByRole("radio").nth(value).check();
  await dialog.getByRole("button", { name: "Применить" }).click();
  await expect(dialog).toHaveCount(0);
}
