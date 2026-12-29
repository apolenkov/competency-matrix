import { expect, type Page, type TestInfo } from "@playwright/test";

import { openAnalysis, ready, signInAs } from "./steps.fixtures.ts";

async function enlarge(page: Page): Promise<void> {
  await page.addStyleTag({ content: "html {font-size:160%}" });
}

async function measureSheet(page: Page) {
  await page.goto("/admin/person/denis-polyansky/rate");
  await enlarge(page);
  return measureMenu(page);
}

async function measureMenu(page: Page) {
  await ready(page);
  return page.locator(".burger").evaluate((button) => {
    const root = button.ownerDocument.documentElement;
    const frame = button.ownerDocument.defaultView;
    const width = frame?.visualViewport?.width ?? 0;
    return {
      scroll: root.scrollWidth,
      width,
      gap: width - button.getBoundingClientRect().right,
    };
  });
}

export async function checkAnalysisMenu(page: Page, info: TestInfo): Promise<void> {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs(page, "Нина Полевая");
  await page.goto("/admin/people");
  await enlarge(page);
  const people = await measureMenu(page);
  await page.goto("/admin/analysis");
  await enlarge(page);
  await ready(page);
  await expect(page.locator("nav.al-card")).toBeVisible();
  const list = await measureMenu(page);
  await page.screenshot({ path: ".artifacts/after-send/list-360-160.png" });
  await openAnalysis(page, "Денис Полянский");
  await ready(page);
  await expect(page.locator("section.al-det")).toBeVisible();
  const person = await measureMenu(page);
  await page.screenshot({ path: ".artifacts/after-send/person-360-160.png" });
  const sheet = await measureSheet(page);
  await info.attach("measurements", {
    body: JSON.stringify({ people, list, person, sheet }),
    contentType: "application/json",
  });
  for (const result of [list, person, sheet]) {
    expect
      .soft(result, JSON.stringify(result))
      .toMatchObject({ scroll: 360, width: 360, gap: people.gap });
  }
}
