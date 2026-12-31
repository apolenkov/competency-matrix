/**
What a press may and may not change on the sheet: a digit rates the skill whose explanation is
open, one cancel takes back the mass press and keeps the hand, and a refusal of the lead stands.
*/
import { expect, type Locator, type Page, test } from "@playwright/test";

import { fillHead, openAllTopics, openRating, ready, signInAs } from "./steps.fixtures.ts";

const OWN = "Денис Полянский";
// The earlier rating scenarios submit the other trainee; this sheet remains editable.
const CHECKED = OWN;

/**
A topic nobody has answered yet, with room for one row by hand and more around it.
*/
async function untouchedTopic(page: Page): Promise<Locator> {
  await openAllTopics(page);
  const name = await page.locator("section[data-topic]").evaluateAll((topics) => {
    const free = topics.find(
      (topic) =>
        topic.querySelectorAll(":scope .sk1").length > 2 &&
        topic.querySelector(":scope .sk1.done, :scope .sk1.sent") === null,
    );
    return free instanceof HTMLElement ? (free.dataset.topic ?? "") : "";
  });
  expect(name, "a topic without a single answer").not.toBe("");
  return page.locator(`section[data-topic="${name}"]`);
}

/**
Every scenario marks a topic of its own on the shared sheet: an emptied one never runs out of them.
*/
async function emptied(page: Page): Promise<Locator> {
  await openAllTopics(page);
  const clear = page.getByRole("button", { name: "Очистить всё" });
  if (await clear.isVisible()) {
    await clear.click();
    await page.getByRole("button", { name: "Очистить", exact: true }).click();
    // What has been sent stays closed and keeps its answer.
    await expect(page.locator(".sk1.done .k:enabled")).toHaveCount(0);
    await saved(page);
    await page.waitForLoadState("networkidle");
  }
  return untouchedTopic(page);
}

async function openOwn(page: Page): Promise<Locator> {
  await signInAs(page, OWN);
  await page.goto("/my/rating");
  await ready(page);
  return emptied(page);
}

async function openChecked(page: Page): Promise<Locator> {
  await signInAs(page, "Виктор Озеров");
  await openRating(page, CHECKED);
  return emptied(page);
}

async function mass(topic: Locator, value: number): Promise<void> {
  await fillHead(topic.locator(".hd"), value);
}

function radio(topic: Locator, row: number, value: number): Locator {
  return topic.locator(".sk1").nth(row).getByRole("radio").nth(value);
}

async function saved(page: Page): Promise<void> {
  await expect(page.locator(".sfoot .save")).toHaveText("Сохранено");
}

test("a digit rates the skill whose explanation is open", async ({ page }) => {
  const topic = await openOwn(page);
  await topic.locator(".sk1").nth(2).locator(".nr").click();
  await expect(page.locator(".skill-details")).toBeVisible();
  await page.keyboard.press("2");
  await expect(radio(topic, 2, 2)).toBeChecked();
  await expect(topic.locator(".sk1.done")).toHaveCount(1);
  await saved(page);
});

test("a digit over the words about a topic rates nothing", async ({ page }) => {
  const topic = await openOwn(page);
  const done = page.locator(".sk1.done");
  const before = await done.count();
  await topic.locator(".row.hd .nr").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("2");
  await page.keyboard.press("Shift+Digit3");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(done).toHaveCount(before);
});

test("the cancel takes the mass press back and keeps the answer put by hand after it", async ({
  page,
}) => {
  const topic = await openOwn(page);
  await mass(topic, 2);
  await radio(topic, 1, 0).click();
  await page.locator(".word").getByRole("button", { name: "Отменить" }).click();
  await expect(topic.locator(".sk1.done")).toHaveCount(1);
  await expect(radio(topic, 1, 0)).toBeChecked();
  await saved(page);
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(radio(topic, 1, 0)).toBeChecked();
  await expect(topic.locator(".sk1.done")).toHaveCount(1);
});

test("an example from work is written in the explanation and is there again later", async ({
  page,
}) => {
  const topic = await openOwn(page);
  const name = topic.locator(".sk1").first().locator(".nr");
  await name.click();
  const field = page.locator(".skill-details").getByRole("textbox", { name: "Пример из работы" });
  // The clearing keeps an earlier example, so the words are new on every run.
  const words = `Разобрал задачу ${String(Date.now())}`;
  await field.fill(words);
  await page.keyboard.press("Escape");
  await saved(page);
  // The focus is back on the name, and no hint rises over the sheet after it.
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  await page.reload();
  await name.click();
  await expect(field).toHaveValue(words);
  await expect(topic.locator(".sk1.done")).toHaveCount(0);
});

test("undo restores the refusal of the lead and its reason alone", async ({ page }) => {
  const topic = await openChecked(page);
  const row = topic.locator(".sk1").first();
  const pop = page.locator(".skill-details");
  await mass(topic, 2);
  await row.locator(".nr").click();
  await pop.getByRole("button", { name: /^Не могу оценить/u }).click();
  await pop.getByRole("textbox", { name: "Почему не можете оценить" }).fill("не работал с ним");
  await page.keyboard.press("Escape");
  await expect(row).toContainText("не могу оценить");

  await mass(topic, 3);
  await expect(radio(topic, 1, 3)).toBeChecked();
  await page.keyboard.press("Control+KeyZ");
  await expect(row.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(radio(topic, 1, 2)).toBeChecked();
});

test("a mark in place of a refusal takes the reason of the refusal away", async ({ page }) => {
  const topic = await openChecked(page);
  const row = topic.locator(".sk1").first();
  const pop = page.locator(".skill-details");
  const reason = pop.getByRole("textbox", { name: "Почему не можете оценить" });
  const refuse = pop.getByRole("button", { name: /^Не могу оценить/u });
  await radio(topic, 0, 3).click();
  await row.locator(".nr").click();
  // Words about a mark do not pass for the reason of a refusal, and a refusal by mistake loses nothing.
  await pop.getByRole("textbox", { name: "Почему так" }).fill("держит сроки");
  await refuse.click();
  await expect(reason).toHaveValue("");
  await refuse.click();
  await expect(pop.getByRole("textbox", { name: "Почему так" })).toHaveValue("держит сроки");
  await expect(radio(topic, 0, 3)).toBeChecked();
  await refuse.click();
  await reason.fill("не работал с ним");
  await page.keyboard.press("Escape");
  await radio(topic, 0, 2).click();
  await saved(page);
  await page.waitForLoadState("networkidle");
  await page.reload();
  await row.locator(".nr").click();
  await expect(pop.getByRole("textbox", { name: "Почему так" })).toHaveValue("");
});

test("a refusal put by mistake over a mass press leaves its row to the same undo", async ({
  page,
}) => {
  const topic = await openChecked(page);
  const done = topic.locator(".sk1.done");
  const pop = page.locator(".skill-details");
  const refuse = pop.getByRole("button", { name: /^Не могу оценить/u });
  await mass(topic, 2);
  await topic.locator(".sk1").first().locator(".nr").click();
  await refuse.click();
  await pop.getByRole("textbox", { name: "Почему не можете оценить" }).fill("ошибся строкой");
  await refuse.click();
  await expect(pop.getByRole("textbox", { name: "Почему так" })).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(done).toHaveCount(await topic.locator(".sk1").count());
  await page.locator(".word").getByRole("button", { name: "Отменить" }).click();
  await expect(done).toHaveCount(0);
  await saved(page);
});

test("a repeated mark replaces nothing and says so", async ({ page }) => {
  const topic = await openOwn(page);
  await mass(topic, 2);
  await topic.locator(".mass").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio").nth(2).check();
  await expect(dialog.getByRole("status")).toHaveText("Другие оценки не заменятся.");
});

test("a mass press waits before replacing hand answers", async ({ page }) => {
  const topic = await openOwn(page);
  const count = await topic.locator(".sk1").count();
  // The hand goes over an older press, so there is something the button could take back by mistake.
  await mass(topic, 2);
  for (let row = 0; row < count; row += 1) await radio(topic, row, 1).click();
  await topic.locator(".mass").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Применить", exact: true })).toBeDisabled();
  await dialog.getByRole("radio").nth(3).check();
  await expect(dialog.getByRole("status")).toContainText(`Будет заменено ${String(count)} ответ`);
  await expect(topic.locator('.k.v1[aria-checked="true"]')).toHaveCount(count);
  await dialog.getByRole("button", { name: "Применить", exact: true }).click();
  await expect(topic.locator('.k.v3[aria-checked="true"]')).toHaveCount(count);
  await page.locator(".word").getByRole("button", { name: "Отменить" }).click();
  await expect(topic.locator('.k.v1[aria-checked="true"]')).toHaveCount(count);
  await saved(page);

  // Restore one filled row and blanks so subsequent scenarios keep the jump-to-blank button.
  await page.getByRole("button", { name: "Очистить всё" }).click();
  await page.getByRole("button", { name: "Очистить", exact: true }).click();
  await expect(page.locator(".sk1.done .k:enabled")).toHaveCount(0);
  await radio(topic, 0, 1).click();
  await saved(page);
});

test("the way to the next blank opens a folded topic", async ({ page }) => {
  await signInAs(page, OWN);
  await page.goto("/my/rating");
  await ready(page);
  await openAllTopics(page);
  // Other scenarios can leave a mix of answered and blank skills in every topic.
  const blank = page.locator(".sk1:not(.done):has(.k:enabled)").first();
  await expect(blank).toBeVisible();
  const id = await blank.getAttribute("id");
  expect(id).toBeTruthy();
  await page.getByRole("button", { name: "Свернуть всё" }).click();
  await expect(page.locator(".sk1")).toHaveCount(0);
  await page.getByRole("button", { name: /^К пустому/u }).click();
  const current = page.locator(".sk1:focus-within");
  await expect(current).toBeInViewport();
  expect(await current.getAttribute("id")).toBe(id);
  await expect(current.getByRole("radio", { checked: true })).toHaveCount(0);
});

test("the lead sends the Library role in two parts without counting an extra mark", async ({
  page,
}) => {
  await signInAs(page, "Виктор Озеров");
  await openRating(page, OWN);
  await openAllTopics(page);
  const extra = page.locator(".sk1.opt").first();
  await extra.getByRole("radio").nth(1).click();
  await saved(page);
  const main = page.getByRole("button", { name: /^Только 2 главных навыка/u });
  const send = page.getByRole("button", { name: "Отправить", exact: true });
  for (const amount of ["2 навыка", "3 навыка"]) {
    await main.click();
    await fillHead(page.locator(".row.all"), 2);
    await saved(page);
    await send.click();
    // A part stands over the canvas, the whole sheet in the foot under it.
    await expect(page.getByText(`Отправлено: ${amount}`).first()).toBeVisible();
  }
  await page.reload();
  await ready(page);
  await page.locator(".past-sends summary").click();
  await expect(page.locator(".past-sends .amount")).toHaveText(["1 навык", "2 навыка"]);
  await expect(page.locator(".strip")).toHaveAttribute("aria-label", "Заполнено 3 из 3");
  await expect(extra.locator(".sent-mark")).toContainText("1");
});
