import { expect, type Locator, type Page, test } from "@playwright/test";

import { horizontalOverflow, tornWords } from "./geometry.fixtures.ts";
import { ready, signInAs } from "./steps.fixtures.ts";

const PERSON = "Денис Полянский";
const SCREENS = [
  { width: 1440, height: 900, text: 100 },
  { width: 360, height: 800, text: 100 },
  { width: 360, height: 800, text: 160 },
];
const CARD_WIDTH = 640;
const TOLERANCE = 1;

async function textBox(locator: Locator) {
  return locator.evaluate((element) => {
    const range = element.ownerDocument.createRange();
    range.selectNodeContents(element);
    const boxes = [...range.getClientRects()].filter((box) => box.width > 0);
    if (boxes.length === 0) throw new Error("Missing visible card text");
    return {
      left: Math.min(...boxes.map((box) => box.left)),
      top: Math.min(...boxes.map((box) => box.top)),
      bottom: Math.max(...boxes.map((box) => box.bottom)),
      font: Number(getComputedStyle(element).fontSize.replace("px", "")),
    };
  });
}

async function checkEmail(email: Locator): Promise<void> {
  await expect(email).toHaveText("denis-polyansky@example.test");
  await expect.soft(email.locator("wbr")).toHaveCount(0);
  expect.soft(await email.evaluateAll(tornWords)).toEqual([]);
  const address = await email.evaluate((element) => {
    const local = element.firstElementChild?.getBoundingClientRect();
    const domain = element.lastElementChild?.getBoundingClientRect();
    if (!local || !domain) throw new Error("Missing address parts");
    return {
      localTop: local.top,
      domainTop: domain.top,
      width: local.width + domain.width,
      available: element.clientWidth,
    };
  });
  if (address.width <= address.available) {
    expect.soft(Math.abs(address.localTop - address.domainTop)).toBeLessThanOrEqual(TOLERANCE);
  }
}

async function checkFacts(card: Locator, isNarrow: boolean): Promise<void> {
  const email = card.getByText(/^[^\s@]+@[^\s@]+$/u);
  const fields = [
    { caption: "Почта", value: email },
    { caption: "Команда", value: card.getByText("Платформа", { exact: true }) },
    { caption: "Проверяющий", value: card.getByText("Виктор Озеров", { exact: true }) },
  ];
  const aligned = await textBox(email);
  for (const { caption, value } of fields) {
    await expect(value).toBeVisible();
    const label = await textBox(card.getByText(caption, { exact: true }));
    const box = await textBox(value);
    expect.soft(Math.abs(box.left - aligned.left), caption).toBeLessThanOrEqual(TOLERANCE);
    if (isNarrow) {
      expect.soft(Math.abs(box.left - label.left), caption).toBeLessThanOrEqual(TOLERANCE);
      expect.soft(box.top + TOLERANCE, caption).toBeGreaterThanOrEqual(label.bottom);
    } else {
      expect.soft(box.left, caption).toBeGreaterThan(label.left);
    }
  }
  await checkEmail(email);
}

async function checkIdentity(card: Locator, isNarrow: boolean): Promise<void> {
  const name = card.getByText(PERSON, { exact: true });
  const title = card.getByText("Младший библиотекарь", { exact: true });
  const grade = card.getByText("грейд Junior", { exact: true });
  for (const value of [name, title, grade]) await expect(value).toBeVisible();
  const [nameBox, titleBox, gradeBox] = await Promise.all([
    textBox(name),
    textBox(title),
    textBox(grade),
  ]);
  const dot = await textBox(card.getByText("·", { exact: true }));
  expect.soft(dot.left).toBeGreaterThan(titleBox.left + TOLERANCE);
  expect.soft(Math.abs(dot.bottom - titleBox.bottom)).toBeLessThanOrEqual(TOLERANCE);
  expect.soft(nameBox.font).toBeGreaterThan(titleBox.font);
  expect.soft(nameBox.bottom).toBeLessThanOrEqual(titleBox.top + TOLERANCE);
  if (!isNarrow) expect.soft(Math.abs(titleBox.top - gradeBox.top)).toBeLessThanOrEqual(TOLERANCE);
}

const HOLD_PATH = "/own-card-layout-pause.js";

async function holdCard(page: Page): Promise<() => void> {
  const gate = Promise.withResolvers<boolean>();
  const url = new URL("/my/card", page.url());
  const pause = new URL(HOLD_PATH, url);
  await page.route(
    (candidate) => candidate.href === url.href || candidate.href === pause.href,
    async (route) => {
      if (route.request().url() === pause.href) {
        await gate.promise;
        await route.fulfill({ contentType: "application/javascript", body: "" });
        return;
      }
      const response = await route.fetch();
      const html = await response.text();
      const start = html.indexOf('class="sk"');
      const end = html.indexOf("</main>", start);
      if (start === -1 || end === -1) throw new Error("Missing own card fallback");
      const body = html.slice(0, end) + `<script src="${HOLD_PATH}"></script>` + html.slice(end);
      await route.fulfill({ response, body });
    },
  );
  return () => {
    gate.resolve(true);
  };
}

async function loadedHeight(page: Page, text: number): Promise<number> {
  const release = await holdCard(page);
  try {
    await page.goto("/my/card", { waitUntil: "commit" });
    const skeleton = page.locator(".sk-stage main .card");
    // Wait for both own-card.css and globals.css before measuring the loading card.
    await expect(skeleton).toHaveCSS("display", "grid");
    await expect(skeleton).toHaveCSS("border-top-width", "1px");
    await expect(skeleton).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("Загрузка");
    await expect(page.getByRole("heading")).toHaveCount(0);
    await page.addStyleTag({ content: `html { font-size: ${String(text)}% }` });
    return await skeleton.evaluate(async (element) => {
      await element.ownerDocument.fonts.ready;
      return element.getBoundingClientRect().height;
    });
  } finally {
    release();
  }
}

async function showCard(page: Page, { width, height, text }: (typeof SCREENS)[number]) {
  await page.setViewportSize({ width, height });
  await signInAs(page, PERSON);
  const loadingHeight = await loadedHeight(page, text);
  await page.waitForLoadState();
  await ready(page);
  return { card: page.locator("main .card"), loadingHeight };
}

for (const { width, height, text } of SCREENS) {
  test(`own card at ${String(width)} px and ${String(text)}% text`, async ({ page }, info) => {
    const { card, loadingHeight } = await showCard(page, { width, height, text });
    await expect(card).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/балл|уровень|оценка лида/iu);
    await page.screenshot({
      path: info.outputPath("own-card.png"),
      fullPage: true,
      animations: "disabled",
    });
    const box = await card.boundingBox();
    expect.soft(box?.width ?? Infinity).toBeLessThanOrEqual(CARD_WIDTH);
    expect.soft(Math.abs((box?.height ?? Infinity) - loadingHeight)).toBeLessThanOrEqual(TOLERANCE);
    expect.soft(await horizontalOverflow(page)).toBe(0);
    await checkIdentity(card, width === 360);
    await checkFacts(card, width === 360);
  });
}

test("a patronymic stays whole at 360 px and 160% text", async ({ page }) => {
  const fullName = "Денис Александрович Полянский";
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs(page, PERSON);
  // Give both the rendered heading and React's copy of the card the same name.
  await page.route("/my/card", async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    const body = html.replaceAll(PERSON, () => fullName);
    await route.fulfill({ response, body });
  });
  await page.goto("/my/card");
  await ready(page);
  await page.addStyleTag({ content: "html { font-size: 160% }" });
  const card = page.locator("main .card");
  const heading = card.getByRole("heading", { name: fullName, exact: true });
  await expect(heading).toBeVisible();
  await heading.evaluate(async (element) => {
    await element.ownerDocument.fonts.ready;
  });
  expect(await heading.evaluateAll(tornWords)).toEqual([]);
  expect(await horizontalOverflow(page)).toBe(0);
  const identity = await textBox(heading);
  const position = await textBox(card.locator(".own-card-position"));
  expect(identity.font).toBeGreaterThan(position.font);
});

async function positionGap(page: Page, width: number): Promise<number> {
  await page.setViewportSize({ width, height: 900 });
  const card = page.locator("main .card");
  const grade = await textBox(card.getByText("грейд Junior", { exact: true }));
  const mail = await textBox(card.getByText("Почта", { exact: true }));
  return mail.top - grade.bottom;
}

test("own card keeps the desktop gap below the position", async ({ page }) => {
  await signInAs(page, PERSON);
  await page.goto("/my/card");
  await ready(page);
  const desktop = await positionGap(page, 1440);
  for (const width of [390, 430]) {
    const gap = await positionGap(page, width);
    expect.soft(Math.abs(gap - desktop), String(width)).toBeLessThanOrEqual(TOLERANCE);
  }
});
