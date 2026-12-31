import { expect, type Locator, type Page, test } from "@playwright/test";

import { openAllTopics, openRating, ready, signInAs } from "./steps.fixtures.ts";

const SIZES = [
  { width: 1440, height: 900, text: 100 },
  { width: 1440, height: 900, text: 160 },
  { width: 360, height: 800, text: 100 },
  { width: 360, height: 800, text: 160 },
] as const;

function row(page: Page, index: number): Locator {
  return page.locator(".sk1").nth(index);
}

function button(page: Page, index: number, value: number): Locator {
  return row(page, index).getByRole("radio").nth(value);
}

// Include blank skills and saved answers outside the viewport. A sent row has no keys: -2.
function marks(page: Page): Promise<number[]> {
  return page
    .locator(".sk1")
    .evaluateAll((rows) =>
      rows.map((item) =>
        item.classList.contains("sent")
          ? -2
          : [...item.querySelectorAll(".k")].findIndex(
              (key) => key.getAttribute("aria-checked") === "true",
            ),
      ),
    );
}

async function blankRun(page: Page, length = 2): Promise<number> {
  const values = await marks(page);
  const start = values.findIndex(
    (_, index) =>
      index + length <= values.length &&
      values.slice(index, index + length).every((value) => value === -1),
  );
  expect(start).toBeGreaterThanOrEqual(0);
  return start;
}

// Let both the focus handler and its pending animation frame run before measuring.
function scrollPosition(page: Page): Promise<number> {
  return page.locator("body").evaluate((body) => {
    const frame = body.ownerDocument.defaultView;
    if (frame === null) throw new Error("Missing sheet window");
    return new Promise<number>((resolve) => {
      frame.requestAnimationFrame(() => {
        frame.requestAnimationFrame(() => {
          resolve(frame.scrollY);
        });
      });
    });
  });
}

async function visibleRow(page: Page, index: number): Promise<number> {
  await row(page, index).evaluate((item) => {
    const box = item.getBoundingClientRect();
    window.scrollBy(0, box.top + box.height / 2 - window.innerHeight / 2);
  });
  await expect(row(page, index)).toBeInViewport({ ratio: 1 });
  return scrollPosition(page);
}

async function enterRun(page: Page, isHeld: boolean): Promise<void> {
  const start = await blankRun(page, 3);
  const expected = await marks(page);
  await button(page, start, 0).focus();
  await page.keyboard.press("2");
  expected[start] = 2;
  await expect(button(page, start + 1, 0)).toBeFocused();
  expect(await marks(page)).toEqual(expected);
  // The role-only filter has three rows. The unfiltered sheet also reaches the products.
  const last = Math.min(start + 4, expected.length - 1);
  for (let index = start + 2; index <= last; index += 1) {
    if (isHeld) await page.keyboard.down("Enter");
    else await page.keyboard.press("Enter");
    expect.soft(await marks(page)).toEqual(expected);
    await expect(button(page, index, 0)).toBeFocused();
  }
  if (isHeld) await page.keyboard.up("Enter");
  await scrollPosition(page);
  await expect(button(page, last, 0)).toBeFocused();
  expect(await marks(page)).toEqual(expected);
}

for (const size of SIZES) {
  test.describe(`sheet keys at ${String(size.width)} and ${String(size.text)} %`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await openCanvas(page);
      await page.addStyleTag({ content: `html { font-size: ${String(size.text)}% }` });
    });

    test("Enter skips consecutive blanks after a digit", async ({ page }) => {
      await enterRun(page, false);
    });

    test("held Enter advances without marking any skill", async ({ page }) => {
      await enterRun(page, true);
    });

    test("Enter on the last skill stays put and Space still rates", async ({ page }) => {
      const expected = await marks(page);
      const last = expected.length - 1;
      const value = expected[last] === 2 ? 3 : 2;
      const key = button(page, last, value);
      await key.focus();
      await page.keyboard.press("Enter");
      await expect(key).toBeFocused();
      expect(await marks(page)).toEqual(expected);
      await page.keyboard.press("Space");
      expected[last] = value;
      expect(await marks(page)).toEqual(expected);
    });

    test("vertical arrows move between skills", async ({ page }) => {
      const index = await blankRun(page);
      const before = await marks(page);
      await button(page, index, 0).focus();
      await page.keyboard.press("ArrowDown");
      await expect(button(page, index + 1, 0)).toBeFocused();
      await page.keyboard.press("ArrowUp");
      await expect(button(page, index, 0)).toBeFocused();
      expect(await marks(page)).toEqual(before);
    });

    test("horizontal arrows stay inside one skill", async ({ page }) => {
      const index = await blankRun(page);
      const before = await marks(page);
      await button(page, index, 1).focus();
      await page.keyboard.press("ArrowRight");
      await expect(button(page, index, 2)).toBeFocused();
      await page.keyboard.press("ArrowLeft");
      await expect(button(page, index, 1)).toBeFocused();
      expect(await marks(page)).toEqual(before);
    });

    test("Tab keeps a visible row in place", async ({ page }) => {
      const index = await blankRun(page);
      const before = await marks(page);
      await row(page, index).locator(".nr").focus();
      await visibleRow(page, index);
      await row(page, index).evaluate((item) => {
        const head = document.querySelector(".shead")?.getBoundingClientRect().bottom ?? 0;
        const gap = item.getBoundingClientRect().top - head;
        if (gap < 0) window.scrollBy(0, Math.floor(gap));
      });
      const position = await scrollPosition(page);
      await page.keyboard.press("Tab");
      await expect(button(page, index, 0)).toBeFocused();
      expect(await scrollPosition(page)).toBe(position);
      expect(await marks(page)).toEqual(before);
    });

    test("Tab reveals a skill hidden under the sticky head", async ({ page }) => {
      await checkTab(page);
    });

    test("a click leaves the sheet still and a digit edits the clicked skill", async ({ page }) => {
      const index = await blankRun(page);
      const expected = await marks(page);
      const position = await visibleRow(page, index);
      const key = button(page, index, 1);
      const header = page.locator(".row.all");
      const height = await header.evaluate((element) => element.getBoundingClientRect().height);
      const top = await key.evaluate((element) => element.getBoundingClientRect().top);
      await key.click();
      expect.soft(await scrollPosition(page)).toBe(position);
      expect(await header.evaluate((element) => element.getBoundingClientRect().height)).toBe(
        height,
      );
      expect(await key.evaluate((element) => element.getBoundingClientRect().top)).toBe(top);
      await expect(key).toBeFocused();
      expected[index] = 1;
      expect(await marks(page)).toEqual(expected);
      await page.keyboard.press("3");
      expected[index] = 3;
      await expect(button(page, index + 1, 0)).toBeFocused();
      expect(await marks(page)).toEqual(expected);
    });
  });
  test.describe(`lead focus at ${String(size.width)} and ${String(size.text)} %`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await signInAs(page, "Виктор Озеров");
      await openRating(page, "Ольга Ключева");
      await openAllTopics(page);
      await page.addStyleTag({ content: `html { font-size: ${String(size.text)}% }` });
      await page.context().setOffline(true);
    });

    test("Enter and ArrowUp reveal names across a topic", async ({ page }) => {
      const index = await openBoundary(page);
      await button(page, index, 0).focus();
      await page.keyboard.press("Enter");
      await expect(row(page, index + 1).locator(".k:focus")).toHaveCount(1);
      await expect.poll(() => isSkillExposed(row(page, index + 1).locator(".k:focus"))).toBe(true);
      await page.keyboard.press("ArrowUp");
      await expect.poll(() => isSkillExposed(row(page, index).locator(".k:focus"))).toBe(true);
    });

    test("Tab reveals a skill hidden under the sticky head", async ({ page }) => {
      await checkTab(page);
    });
  });
}

async function checkTab(page: Page): Promise<void> {
  // Give even the short sheet enough space to scroll a row under the sticky head.
  await page.addStyleTag({ content: ".sheet-main.wrap { padding-bottom: 100vh }" });
  const index = await blankRun(page);
  const before = await marks(page);
  await row(page, index).locator(".nr").focus();
  await row(page, index).evaluate((item) => {
    window.scrollBy(0, item.getBoundingClientRect().bottom - 2);
  });
  const key = button(page, index, 0);
  expect(await isSkillExposed(key)).toBe(false);
  await page.keyboard.press("Tab");
  await expect(key).toBeFocused();
  await expect.poll(() => isSkillExposed(key)).toBe(true);
  expect(await marks(page)).toEqual(before);
}

function isSkillExposed(key: Locator): Promise<boolean> {
  return key.evaluate((element) => {
    const name = element.closest(".sk1")?.querySelector(".nr");
    const head = document.querySelector(".shead");
    const all = document.querySelector(".row.all");
    const foot = document.querySelector(".sfoot");
    if (!name || !head || !all || !foot) throw new Error("Incomplete sheet");
    const top = Math.max(
      head.getBoundingClientRect().bottom,
      getComputedStyle(all).position === "sticky" ? all.getBoundingClientRect().bottom : 0,
    );
    return [name, element].every((part) => {
      const box = part.getBoundingClientRect();
      return box.top >= top && box.bottom <= foot.getBoundingClientRect().top;
    });
  });
}

async function openCanvas(page: Page): Promise<void> {
  await signInAs(page, "Виктор Озеров");
  await page.goto("/my/rating");
  await ready(page);
  await openAllTopics(page);
  await expect(page.locator(".sk1").first()).toBeVisible();
  // Earlier scenarios may leave answers. Clear only the offline draft.
  await page.context().setOffline(true);
  const clear = page.getByRole("button", { name: "Очистить всё" });
  if (!(await clear.isVisible())) return;
  await clear.click();
  await page.getByRole("button", { name: "Очистить", exact: true }).click();
  await expect(page.locator(".sk1.done")).toHaveCount(0);
}

async function checkBoundary(page: Page, index: number): Promise<void> {
  const expected = await marks(page);
  await button(page, index, 0).focus();
  for (const key of ["Enter", "ArrowDown"]) {
    await page.keyboard.press(key);
    await expect(row(page, index + 1).locator(".k:focus")).toHaveCount(1);
    await page.keyboard.press("ArrowUp");
    await expect(row(page, index).locator(".k:focus")).toHaveCount(1);
    expect(await marks(page)).toEqual(expected);
  }
  const value = expected[index] === 3 ? 1 : 3;
  await page.keyboard.press(String(value));
  expected[index] = value;
  await expect(row(page, index + 1).locator(".k:focus")).toHaveCount(1);
  expect(await marks(page)).toEqual(expected);
}

/**
The first edge between two rows that still take an answer: the keys pass over a sent one.
*/
async function openBoundary(page: Page): Promise<number> {
  const edges = await boundaries(page);
  for (const index of edges) {
    const isAbove = (await button(page, index, 0).count()) > 0;
    if (isAbove && (await button(page, index + 1, 0).count()) > 0) return index;
  }
  throw new Error("Missing boundary");
}

function boundaries(page: Page): Promise<number[]> {
  return page.locator(".sk1").evaluateAll((rows) =>
    rows.flatMap((item, index) => {
      const next = rows[index + 1];
      return !next || item.closest("[data-topic]") === next.closest("[data-topic]") ? [] : index;
    }),
  );
}

test("keys cross each topic boundary in screen order", async ({ page }) => {
  await openCanvas(page);
  const edges = await boundaries(page);
  expect(edges.length).toBeGreaterThan(0);
  for (const index of edges) await checkBoundary(page, index);
});

test("Enter follows every row of the entire visible sheet in DOM order", async ({ page }) => {
  await openCanvas(page);
  const order = await page.locator(".sk1").evaluateAll((rows) => rows.map((item) => item.id));
  const before = await marks(page);
  await button(page, 0, 0).focus();
  const focused = page.locator(".sk1:focus-within");
  const visited = [await focused.getAttribute("id")];
  for (const id of order.slice(1)) {
    await page.keyboard.press("Enter");
    const current = await focused.getAttribute("id");
    expect(current).toBe(id);
    visited.push(current);
  }
  expect(visited).toEqual(order);
  expect(await marks(page)).toEqual(before);
});

async function expectCovered(page: Page, trigger: Locator): Promise<void> {
  const before = await marks(page);
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  for (const key of ["2", "Shift+Digit3", "ArrowDown", "ArrowUp", "Control+KeyZ"]) {
    await page.keyboard.press(key);
    await expect(dialog).toBeVisible();
    await expect(page.locator(".sk1:focus-within")).toHaveCount(0);
    expect(await marks(page)).toEqual(before);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
}

test("the topic panel keeps keys off the sheet", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openCanvas(page);
  await expectCovered(page, page.getByRole("button", { name: "Темы", exact: true }));
});

test("the lead's mass refusal keeps keys off the sheet", async ({ page }) => {
  await signInAs(page, "Виктор Озеров");
  await openRating(page, "Ольга Ключева");
  await openAllTopics(page);
  await expect(page.locator(".sk1").first()).toBeVisible();
  await page.context().setOffline(true);
  const all = page.locator(".row.all");
  await expectCovered(page, all.locator(".no"));
  await expectCovered(page, all.locator(".mass"));
});

test("a digit after Tab rates the next name without replacing the previous answer", async ({
  page,
}) => {
  await openCanvas(page);
  const index = await blankRun(page);
  const expected = await marks(page);
  await button(page, index, 1).click();
  expected[index] = 1;
  await button(page, index, 3).focus();
  await page.keyboard.press("Tab");
  await expect(row(page, index + 1).locator(".nr")).toBeFocused();
  await page.keyboard.press("3");
  expected[index + 1] = 3;
  expect(await marks(page)).toEqual(expected);
});

for (const isFolded of [false, true]) {
  test(`jump starts at the first blank with ${isFolded ? "a hidden focus" : "no focus"}`, async ({
    page,
  }) => {
    await openCanvas(page);
    const first = page.locator(".sk1:not(.done):not(.opt):has(.k:enabled)").first();
    const id = await first.getAttribute("id");
    expect(id).toBeTruthy();
    if (isFolded) {
      const topic = page.locator("section[data-topic]").first();
      await topic.locator(".sk1 .k:enabled").last().focus();
      await topic.locator(".fold").click();
    }
    await page.getByRole("button", { name: /^К пустому/u }).click();
    await expect(page.locator(".sk1:focus-within")).toHaveAttribute("id", String(id));
  });
}

for (const key of ["ArrowDown", "ArrowUp", "Enter"]) {
  test(`${key} moves past inline details and a digit rates only the focused skill`, async ({
    page,
  }) => {
    await openCanvas(page);
    const start = await blankRun(page, 4);
    const index = start + 1;
    const next = key === "ArrowUp" ? start : start + 2;
    const expected = await marks(page);
    await row(page, index).locator(".nr").click();
    const details = page.locator(".skill-details");
    await details.locator("p").first().click();
    await page.keyboard.press(key);
    await expect(button(page, next, 0)).toBeFocused();
    await expect(details).toBeVisible();
    expect(await marks(page)).toEqual(expected);
    await page.keyboard.press("2");
    expected[next] = 2;
    expect(await marks(page)).toEqual(expected);
    await expect(button(page, next + 1, 0)).toBeFocused();
  });
}

test("ArrowDown scrolls when every topic is folded", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await openCanvas(page);
  const fold = page.getByRole("button", { name: "Свернуть всё" });
  await fold.click();
  await page.getByRole("button", { name: "Развернуть всё" }).blur();
  await expect(page.locator(".sk1")).toHaveCount(0);
  await page.addStyleTag({ content: ".sheet-main.wrap { padding-bottom: 100vh }" });
  await page.locator("body").evaluate((body) => {
    body.ownerDocument.defaultView?.scrollTo(0, 0);
  });
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => scrollPosition(page)).toBeGreaterThan(0);
});

test("only blanks keeps rated rows in keyboard order", async ({ page }) => {
  await openCanvas(page);
  await page.getByRole("button", { name: "Только пустые" }).click();
  await enterRun(page, false);
});

for (const position of ["blank", "last"]) {
  test(`Enter moves or stops and Space rates only the focused value with ${position} details open`, async ({
    page,
  }) => {
    await openCanvas(page);
    const expected = await marks(page);
    const index = position === "last" ? expected.length - 1 : await blankRun(page);
    await row(page, index).locator(".nr").focus();
    await page.keyboard.press("Enter");
    const details = page.locator(".skill-details");
    await expect(details).toBeVisible();
    await page.keyboard.press("Tab");
    const value = expected[index] === 0 ? 1 : 0;
    if (value === 1) await page.keyboard.press("Tab");
    await expect(button(page, index, value)).toBeFocused();
    await page.keyboard.press("Enter");
    expect(await marks(page)).toEqual(expected);
    const target = position === "last" ? index : index + 1;
    await expect(button(page, target, value)).toBeFocused();
    await page.keyboard.press("Space");
    expected[target] = value;
    expect(await marks(page)).toEqual(expected);
    await expect(details).toBeVisible();
  });
}

test("forced colors keep the selected rating distinct when focus moves", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await openCanvas(page);
  const index = await blankRun(page, 1);
  const selected = button(page, index, 0);
  await selected.click();
  await page.keyboard.press("ArrowRight");
  const next = button(page, index, 1);
  await expect(next).toBeFocused();
  await expect(selected).toBeChecked();
  await expect(selected).toHaveCSS("text-decoration-line", "underline");
  await expect(next).toHaveCSS("text-decoration-line", "none");
});
