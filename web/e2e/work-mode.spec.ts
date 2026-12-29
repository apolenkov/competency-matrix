// The work mode of the built application: no invented people, and the first administrator gets in by a link.
import { type ChildProcess, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";

import { expect, type Page, test } from "@playwright/test";

import { recordAnswers } from "./steps.fixtures.ts";

const PORT = "3518";
const ADDRESS = `http://localhost:${PORT}`;
const START_LIMIT_MS = 60_000;
const ROOT = new URL("../..", import.meta.url).pathname;
const PREPARED = new URL("work-mode.fixtures.ts", import.meta.url).href;
const PASSWORD = "training-first-admin";
const COMPANY = "Войти через учётную запись компании";
const MOST_FROM_ADDRESS = 30;
/**
What thirty-one guesses from one place get, in the order of the numbers.
*/
const LIMITED = [...Array.from({ length: MOST_FROM_ADDRESS }, () => 401), 429];
const KNOCK_MS = 2;

interface Kind {
  readonly hasCompanySignIn?: boolean;
  readonly hasNobody?: boolean;
}

function start({ hasCompanySignIn = false, hasNobody = false }: Kind): ChildProcess {
  const next = ["node_modules/next/dist/bin/next", "start", "web", "--hostname", "localhost"];
  return spawn("node", ["--import", PREPARED, ...next, "--port", PORT], {
    cwd: ROOT,
    env: {
      ...process.env,
      APP_MODE: "work",
      APP_URL: ADDRESS,
      CHECK_COMPANY: String(hasCompanySignIn),
      CHECK_NOBODY: String(hasNobody),
    },
  });
}

/**
Collects what the application prints until the link of the administrator comes.
*/
async function linkOf(child: ChildProcess): Promise<string> {
  let text = "";
  child.stdout?.on("data", (part: Buffer) => {
    text += part.toString("utf8");
  });
  await expect
    .poll(() => /LINK (\S+)\n/u.exec(text)?.[1], { timeout: START_LIMIT_MS })
    .toBeDefined();
  return /LINK (\S+)\n/u.exec(text)?.[1] ?? "";
}

/**
A working application of its own for one check.
*/
async function withWork(kind: Kind, check: (link: string) => Promise<void>): Promise<void> {
  const child = start(kind);
  try {
    await check(await linkOf(child));
  } finally {
    child.kill();
    await once(child, "exit");
  }
}

async function untilOpen(page: Page): Promise<void> {
  await expect(async () => {
    const response = await page.request.get(`${ADDRESS}/sign-in`);
    expect(response.ok()).toBe(true);
  }).toPass({ timeout: START_LIMIT_MS });
}

/**
A guess that names a place and a mail of its own, so only the address of the connection can stop it.
*/
async function guess(attempt: number): Promise<number> {
  const response = await fetch(`${ADDRESS}/auth/password`, {
    method: "POST",
    headers: { origin: ADDRESS, "x-forwarded-for": `203.0.113.${String(attempt)}` },
    body: new URLSearchParams({
      email: `guess-${String(attempt)}@example.org`,
      password: randomUUID(),
    }),
  });
  return response.status;
}

/**
Knocks until something listens, so the guess is in line before the application is ready.
*/
async function guessAtStart(attempt: number): Promise<number> {
  const limit = Date.now() + START_LIMIT_MS;
  while (Date.now() < limit) {
    try {
      return await guess(attempt);
    } catch {
      await sleep(KNOCK_MS);
    }
  }
  throw new Error("The application did not start");
}

test("the work mode knows no training person and lets the first administrator in", async ({
  page,
}) => {
  await withWork({}, async (link) => {
    await untilOpen(page);
    const answers = recordAnswers(page);
    await page.goto(`${ADDRESS}/sign-in`);
    await expect(page.getByLabel("Почта")).toHaveValue("");
    await expect(page.getByRole("combobox")).toHaveCount(0);
    await expect(page.getByRole("link", { name: COMPANY })).toHaveCount(0);
    await page.goto(`${ADDRESS}${link}`);
    await page.getByLabel("Новый пароль").fill(PASSWORD);
    await page.getByRole("button", { name: "Сохранить пароль" }).click();
    await page.getByRole("link", { name: "Войти", exact: true }).click();
    const text = await answers();
    expect(text).toContain("Матрица компетенций");
    expect(text).not.toMatch(/example\.test|training-|Учебный|Полевая/u);
    await expect(async () => {
      await page.getByLabel("Почта").fill("first@example.org");
      await page.getByLabel("Пароль", { exact: true }).fill(PASSWORD);
      await page.getByRole("button", { name: "Войти", exact: true }).click();
      await expect(page).toHaveURL(/\/admin/u, { timeout: 5000 });
    }).toPass();
  });
});

test("without a trusted proxy the header of the client does not lift the limit of the address", async ({
  page,
}) => {
  await withWork({ hasCompanySignIn: true }, async () => {
    await untilOpen(page);
    await page.goto(`${ADDRESS}/sign-in`);
    await expect(page.getByRole("link", { name: COMPANY })).toBeVisible();
    await page.goto(`${ADDRESS}/sign-in?from=%2Fmy%2Fcard`);
    await expect(page.getByRole("link", { name: COMPANY })).toHaveAttribute(
      "href",
      "/auth/saml/login?from=%2Fmy%2Fcard",
    );
    const statuses: number[] = [];
    for (let attempt = 1; attempt <= MOST_FROM_ADDRESS + 1; attempt += 1) {
      statuses.push(await guess(attempt));
    }
    expect(statuses).toEqual(LIMITED);
  });
});

test("the header of the client does not lift the limit in the first moments of the start either", async () => {
  await withWork({}, async () => {
    const statuses = await Promise.all(
      Array.from({ length: MOST_FROM_ADDRESS + 1 }, (_, index) => guessAtStart(index + 1)),
    );
    expect(statuses.toSorted((first, second) => first - second)).toEqual(LIMITED);
  });
});

test("the work mode answers nobody when no administrator can sign in", async () => {
  await withWork({ hasNobody: true }, async () => {
    // The guess waits in line for the start, so its answer comes after the check of the administrators.
    expect(await guessAtStart(1)).toBe(500);
    const page = await fetch(`${ADDRESS}/sign-in`);
    expect(page.status).toBe(500);
  });
});
