// The administrator who is the assigned reviewer goes the whole way from the dashboard and back to it.
import { expect, type Locator, type Page, test } from "@playwright/test";

import { answerAndSend, ready, signInAs } from "./steps.fixtures.ts";

const REVIEWER = "Нина Полевая";
const CHECKED = { id: "viktor-ozerov", name: "Виктор Озеров" };
const OTHER = "olga-klyucheva";
const OWN_ADDRESS = "/admin/person/nina-polevaya/rate";
const CARD = `/admin/person/${CHECKED.id}`;
const SHEET = /\/group\/[^/]+\/rating$/u;
const SHOTS = new URL("../../.artifacts/rate-from-dashboard", import.meta.url).pathname;

function memberOf(page: Page): Locator {
  return page.locator(`.sum-member[data-person="${CHECKED.id}"]`);
}

/**
The card and the old address lead to the same sheet of the reviewer as the dashboard does.
*/
test("the card of a person opens the sheet of the assigned reviewer too", async ({ page }) => {
  await signInAs(page, REVIEWER);
  await page.goto(CARD);
  await page.getByRole("link", { name: "Оценить", exact: true }).click();
  await expect(page).toHaveURL(SHEET);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(CHECKED.name);
  await page.goto(`${CARD}/rate`);
  await expect(page).toHaveURL(SHEET);
  await expect(page.locator(".in-place")).toHaveCount(0);
  // Somebody else's person opens on the sheet of the administrator, and every step says whose check it is.
  await page.goto("/admin");
  await page.setViewportSize({ width: 1440, height: 900 });
  const other = page.locator(`.sum-member[data-person="${OTHER}"]`);
  await expect(other).toContainText("Ольга Ключева");
  await expect(other.locator(".sum-go")).toHaveText("Оценить");
  // The word stays in the line of the name, so the row is as high as the one of the own person.
  const [height, own] = [await other.boundingBox(), await memberOf(page).boundingBox()];
  expect(height?.height).toBe(own?.height);
  await page.goto(`/admin/person/${OTHER}`);
  await page.getByRole("link", { name: "Оценить", exact: true }).click();
  await expect(page).toHaveURL(`/admin/person/${OTHER}/rate`);
  await expect(page.locator(".in-place")).toHaveText("Лид: Виктор Озеров");
  // The own address opens no sheet at all. With an own assessment, before and after the issue: hidden-stage.test.ts.
  await page.goto(OWN_ADDRESS);
  await expect(page).toHaveURL(OWN_ADDRESS);
  await ready(page);
  await expect(page.getByRole("radiogroup")).toHaveCount(0);
});

test("the assigned administrator rates from the dashboard, and the wait turns into the analysis", async ({
  page,
}) => {
  await signInAs(page, REVIEWER);
  await page.goto("/admin");
  await ready(page);
  await expect(memberOf(page)).toContainText("Оценить");
  await page.screenshot({ path: `${SHOTS}/before.png`, fullPage: true });
  await memberOf(page).click();
  await expect(page).toHaveURL(SHEET);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(CHECKED.name);
  await answerAndSend(page);
  const foot = page.locator(".sfoot");
  await expect(foot.getByRole("link", { name: "Анализ: Виктор Озеров" })).toHaveAttribute(
    "href",
    /admin\/analysis\?review=/u,
  );
  const next = foot.getByRole("link", { name: /Оценить следующего:/u });
  await expect(next).toBeVisible();
  const address = await next.getAttribute("href");
  await expect(foot.getByRole("link", { name: "Моя команда" })).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/sent.png` });
  await captureSent(page);
  await page.getByRole("link", { name: "Дашборд", exact: true }).click();
  await expect(memberOf(page)).toContainText("самооценка не начата");
  await expect(memberOf(page).locator(".sum-go")).toHaveCount(0);
  await expect(page.locator(".sum-member:has(.now)").first()).toHaveAttribute(
    "href",
    String(address),
  );
  await expect(memberOf(page)).not.toContainText("Оценить");
  await expect(page.locator(".sum-team", { has: memberOf(page) })).not.toContainText("Ждут вашей");
  await page.screenshot({ path: `${SHOTS}/after.png`, fullPage: true });
  await memberOf(page).click();
  await expect(page).toHaveURL(/\/admin\/analysis\?review=/u);
  await expect(page.getByRole("region", { name: `Анализ: ${CHECKED.name}` })).toBeVisible();
  await expect(page.locator(".al-role")).toHaveCount(0);
  await expect(page.locator(".al-wait-line")).toHaveText(
    "Самооценка не начата. Балл появится, когда готовы обе оценки.",
  );
  // Everything is answered: the card offers the sheet of the administrator, as for anybody else.
  await page.goto(CARD);
  await page.getByRole("link", { name: "Оценить", exact: true }).click();
  await expect(page).toHaveURL(`${CARD}/rate`);
  await checkCorrection(page);
});

/**
A corrected answer closes after the sending, and only an explicit press opens it again.
*/
async function checkCorrection(page: Page): Promise<void> {
  await ready(page);
  const marks = page.locator(".sheet .k");
  const change = page.getByRole("button", { name: "Изменить", exact: true });
  for (const value of [1, 2]) {
    if (value === 2) await change.click();
    await page.locator(".sk1").first().getByRole("radio").nth(value).click();
    await expect(page.locator(".sfoot .save")).toHaveText("Сохранено");
    await page.getByRole("button", { name: "Отправить", exact: true }).click();
    await expect(page.locator(".sfoot")).toContainText("Отправлено");
    await expect(marks).toHaveCount(0);
    await expect(page.locator(".row.all")).toHaveCount(0);
    await expect(page.locator(".sent-mark").first()).toContainText(`${String(value)} · `);
  }
  await undoAfterReload(page);
}

/**
A sheet that came with a draft stays open when the mark is back to the sent one.
*/
async function undoAfterReload(page: Page): Promise<void> {
  const saved = page.locator(".sfoot .save");
  const first = page.locator(".sk1").first().getByRole("radio");
  await page.getByRole("button", { name: "Изменить", exact: true }).click();
  await first.nth(1).click();
  await expect(saved).toHaveText("Сохранено");
  await page.reload();
  await ready(page);
  await first.nth(2).click();
  await expect(saved).toHaveText("Сохранено");
  await page.waitForLoadState("networkidle");
  await expect(first.nth(2)).toBeChecked();
  await expect(page.getByRole("button", { name: "Отправить", exact: true })).toBeVisible();
}

async function captureSent(page: Page): Promise<void> {
  for (const [width, text] of [
    [1440, 100],
    [360, 100],
    [360, 160],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.addStyleTag({ content: `html {font-size:${String(text)}%}` });
    await expect(page.locator(".sfoot").getByRole("link")).toHaveCount(2);
    expect(await page.locator("html").evaluate((root) => root.scrollWidth)).toBe(width);
    await page.screenshot({
      path: `.artifacts/after-send/admin-${String(width)}-${String(text)}.png`,
    });
  }
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.addStyleTag({ content: "html {font-size:100%}" });
}
