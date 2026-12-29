import { expect, type Page, test } from "@playwright/test";

import { openAnalysis, openRating, ready, signInAs } from "./steps.fixtures.ts";

const PAUSE = "/loading-paint.js";

// Hold the HTML parser after the actual fallback, before React can replace it.
// Every screen must show its skeleton: slow-database.ts keeps the server from answering instantly.
async function holdScreen(page: Page, url: string): Promise<() => void> {
  const gate = Promise.withResolvers<boolean>();
  await page.route(
    PAUSE,
    async (route) => {
      await gate.promise;
      await route.fulfill({ contentType: "application/javascript", body: "" });
    },
    { times: 1 },
  );
  await page.route(
    url,
    async (route) => {
      const response = await route.fetch();
      const html = await response.text();
      const start = html.indexOf('class="sk"');
      const end = html.indexOf("</main>", start);
      if (start === -1 || end === -1) return route.fulfill({ response });
      const body = html.slice(0, end) + `<script src="${PAUSE}"></script>` + html.slice(end);
      await route.fulfill({ response, body });
    },
    { times: 1 },
  );
  return () => {
    gate.resolve(true);
  };
}

async function geometry(page: Page) {
  return page.locator("body").evaluate(async (body) => {
    await body.ownerDocument.fonts.ready;
    const rect = (selector: string) => body.querySelector(selector)?.getBoundingClientRect();
    const main = rect("main");
    if (main === undefined) throw new Error("Missing screen body");
    return {
      bar: rect(".band-bar")?.height,
      head: rect(".band")?.height,
      title: rect("h1")?.y,
      tabTop: rect(".tabs")?.y,
      tabs: rect(".tabs")?.height,
      sheet: rect(".shead")?.height,
      content: [main.x, main.y, main.width],
    };
  });
}

async function shifts(page: Page): Promise<number[]> {
  return page.locator("body").evaluate(async (body) => {
    const frame = body.ownerDocument.defaultView;
    if (!frame?.PerformanceObserver.supportedEntryTypes.includes("layout-shift"))
      throw new Error("Missing layout shift observer");
    const values: number[] = [];
    const record = (entry: PerformanceEntry): void => {
      if ("value" in entry && typeof entry.value === "number") values.push(entry.value);
    };
    const observer = new frame.PerformanceObserver((list) => {
      for (const entry of list.getEntries()) record(entry);
    });
    observer.observe({ type: "layout-shift", buffered: true });
    await new Promise<void>((resolve) => {
      frame.requestAnimationFrame(() => {
        frame.requestAnimationFrame(() => {
          resolve();
        });
      });
    });
    for (const entry of observer.takeRecords()) record(entry);
    observer.disconnect();
    return values;
  });
}

async function checkScreen(page: Page, path: string): Promise<void> {
  const url = new URL(path, page.url()).href;
  const release = await holdScreen(page, url);
  const before = await (async () => {
    try {
      await page.goto(url, { waitUntil: "commit" });
      await expect(page.locator(".sk-stage")).toBeVisible();
      await expect(page.getByRole("status")).toHaveText("Загрузка");
      await expect(page.getByRole("heading")).toHaveCount(0);
      // Under load the parser can get here before the styles: without them nothing is worth measuring.
      await expect(page.locator("body")).toHaveCSS("margin", "0px");
      await expect(page.locator(".sk-box").first()).toHaveCSS("animation-name", "none");
      if (url.includes("review=")) await expect(page.locator(".sk .al-two")).toBeVisible();
      return await geometry(page);
    } finally {
      release();
    }
  })();
  await page.waitForLoadState();
  await ready(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await geometry(page), url).toEqual(before);
  expect(await shifts(page), url).toEqual([]);
}

async function checkAdmin(page: Page): Promise<void> {
  await signInAs(page, "Нина Полевая");
  for (const path of [
    "/admin",
    "/admin/people",
    "/admin/teams",
    "/admin/dictionaries",
    "/admin/dictionaries/jobs",
    "/admin/dictionaries/grades",
    "/admin/journal",
    "/admin/dictionaries?show=deleted",
    "/admin/roles",
  ])
    await checkScreen(page, path);
  await page.locator(".rl-table td:first-child a").first().click();
  await page.waitForURL("**/admin/roles/*");
  await checkScreen(page, page.url());
  await checkScreen(page, "/admin/analysis");
  await openAnalysis(page, "Анна Берёзова");
  await expect(page.locator(".al-det")).toBeVisible();
  await checkScreen(page, page.url());
  await page.goto("/admin/people");
  await page.getByRole("link", { name: "Ольга Ключева", exact: true }).click();
  await expect(page.locator("main .pf-form")).toBeVisible();
  await checkScreen(page, page.url());
  await page.getByRole("link", { name: "Оценить", exact: true }).click();
  await expect(page.locator("section.shead")).toBeVisible();
  await checkScreen(page, page.url());
}

for (const width of [360, 1440]) {
  test(`no loading shift for administrator screens at ${String(width)} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await checkAdmin(page);
  });

  test(`no loading shift for personal and team screens at ${String(width)} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await signInAs(page, "Денис Полянский");
    for (const path of ["/my/rating", "/my/card", "/my/journal"]) await checkScreen(page, path);
    await page.context().clearCookies();
    await signInAs(page, "Виктор Озеров");
    await checkScreen(page, "/group");
    await openRating(page, "Мария Снегова");
    await checkScreen(page, page.url());
  });
}
