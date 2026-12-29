import { expect, type Page, test } from "@playwright/test";

import { fillHead, openAllTopics, openAnalysis, openRating, signInAs } from "./steps.fixtures.ts";

const ADMIN = "Нина Полевая";
const LEAD = "Виктор Озеров";
const DENIS = "Денис Полянский";
const IGOR = "Игорь Лугов";

async function sent(page: Page): Promise<void> {
  await signInAs(page, LEAD);
  await openRating(page, IGOR);
  await openAllTopics(page);
  if (await page.locator(".sk1 .k:enabled").count()) {
    const locked = page.locator(".sk1 .sent-mark");
    const saved = await locked.allTextContents();
    const section = page.locator("section[data-topic]:has(.sk1 .k:enabled)").first();
    await fillHead(section.locator(".hd"), 2);
    await expect(section.locator(".sk1 .k:enabled[aria-checked=true]").first()).toBeVisible();
    expect(await locked.allTextContents()).toEqual(saved);
    await page.getByRole("button", { name: "Отправить", exact: true }).click();
  }
  await expect(page.locator(".sfoot")).toContainText("Отправлено");
}

async function capture(page: Page, name: string): Promise<void> {
  for (const [width, text] of [
    [1440, 100],
    [360, 100],
    [360, 160],
  ] as const) {
    await page.setViewportSize({ width, height: text === 160 ? 1200 : 900 });
    await page.addStyleTag({ content: `html {font-size:${String(text)}%}` });
    if (name === "closing") await checkClosing(page, width);
    expect(await page.locator("html").evaluate((root) => root.scrollWidth)).toBe(width);
    await page.screenshot({
      path: `.artifacts/after-send/${name}-${String(width)}-${String(text)}.png`,
    });
  }
}

test("a sent sheet keeps one mark for a skill and nothing to press by mistake", async ({
  page,
}) => {
  await sent(page);
  await expect(page.locator(".row.all,.sheet .k,.sheet .no")).toHaveCount(0);
  await expect(page.locator(".sent-mark")).toHaveCount(await page.locator(".sk1").count());
  await expect(page.locator(".sent-mark").first()).toHaveText(/^[0-3] · |^Не могу оценить$/u);
  await expect(page.getByRole("button", { name: "Только пустые" })).toHaveCount(0);
  await expect(page.getByText("Отправленные оценки закрыты.")).toHaveCount(0);
  await expect(page.getByText(/изменить нельзя/iu)).toHaveCount(0);
  await capture(page, "sent");
});

test("lead continues with the first waiting teammate", async ({ page }) => {
  await sent(page);
  const foot = page.locator(".sfoot");
  await expect(foot.getByRole("link", { name: "Моя команда" })).toHaveAttribute("href", "/group");
  await expect(foot.getByRole("link", { name: /Анализ/u })).toHaveCount(0);
  const next = foot.getByRole("link", { name: /Оценить следующего:/u });
  await expect(next).toHaveText(`Оценить следующего: ${DENIS}`);
  const label = await next.innerText();
  await next.click();
  await expect(page.locator("h1")).toHaveText(label.replace("Оценить следующего: ", ""));
});

test("the employee can still edit every skill and open their card", async ({ page }) => {
  await signInAs(page, IGOR);
  await page.goto("/my/rating");
  await openAllTopics(page);
  await expect(page.locator(".sk1").first()).toBeVisible();
  const rows = page.locator(".sk1");
  await expect(rows.filter({ has: page.getByRole("radio", { disabled: false }) })).toHaveCount(
    await rows.count(),
  );
  await expect(rows.locator(".sent-mark")).toHaveCount(0);
  await expect(rows.getByRole("radio", { checked: true })).toHaveCount(
    await page.locator(".sk1.done").count(),
  );
  await expect(page.getByRole("button", { name: /^(?:Отправить|Отозвать)$/u })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Моя карточка", exact: true })).toHaveAttribute(
    "href",
    "/my/card",
  );
  await capture(page, "employee");
});

for (const [person, note] of [
  [DENIS, "Самооценка в работе."],
  ["Ольга Ключева", "Ждёт оценки лида."],
] as const) {
  test(`analysis explains the missing side once for ${person}`, async ({ page }) => {
    await signInAs(page, ADMIN);
    await page.goto("/admin/analysis");
    await openAnalysis(page, person);
    const detail = page.locator(".al-det");
    await expect(detail.locator(".al-wait-line")).toHaveText(
      `${note} Балл появится, когда готовы обе оценки.`,
    );
    await expect(detail.getByText(note)).toHaveCount(1);
    await expect(detail.getByRole("button", { name: "Начать разговор" })).toHaveCount(0);
    await expect(detail.locator(".al-senior")).toHaveCount(0);
    if (person === DENIS) await capture(page, "analysis");
  });
}

test("closing names the waiting people and offers cancel first", async ({ page }) => {
  await signInAs(page, ADMIN);
  const bar = page.locator(".ad-period-bar");
  const waiting = await page.locator(".sum-member:has(.now) .sum-name").allTextContents();
  expect(waiting).toContain(LEAD);
  await bar.getByRole("button", { name: "Подвести итоги", exact: true }).click();
  await expect(bar).toContainText(`Ещё не оценены: ${waiting.slice(0, 5).join(", ")}`);
  await expect(bar).not.toContainText(ADMIN);
  await expect(bar.getByRole("button")).toHaveText(["Отмена", "Подвести итоги"]);
  await expect(bar.locator(".cfm")).toHaveCSS("display", "flex");
  await expect(bar).toContainText("Ответы больше нельзя будет изменить. Продолжить?");
  await capture(page, "closing");
  await bar.getByRole("button", { name: "Отмена", exact: true }).click();
  await expect(bar.getByRole("button")).toHaveText(["Зафиксировать на дату", "Подвести итоги"]);
});

async function checkClosing(page: Page, width: number): Promise<void> {
  await page.locator(".ad-period-bar").evaluate((bar) => {
    bar.scrollIntoView({ block: "end" });
  });
  if (width !== 1440) return;
  const buttons = page.locator(".ad-period-bar .cfm button");
  const cancel = await buttons.first().boundingBox();
  const confirm = await buttons.last().boundingBox();
  if (!cancel || !confirm) throw new Error("Missing period controls");
  expect(cancel.y).toBe(confirm.y);
  expect(cancel.x + cancel.width).toBeLessThan(confirm.x);
}
