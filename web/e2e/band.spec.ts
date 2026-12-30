import { expect, type Page, test } from "@playwright/test";

import { horizontalOverflow, tornWords } from "./geometry.fixtures.ts";
import { openAnalysis, openRating, ready, signInAs } from "./steps.fixtures.ts";

/**
The band may differ by a hair of rounding, never by a jump.
*/
const TOLERANCE = 1;

interface Shape {
  readonly top: number;
  readonly brandTop: number;
  readonly titles: number;
}

/**
Every screen holds exactly one h1: the band head on ordinary screens, the stuck head on a sheet.
What must not jump is the menu line, so the shape counts the titles and measures the menu only.
*/
async function shape(page: Page): Promise<Shape> {
  await ready(page);
  const [top, brand, titles] = await Promise.all([
    page.locator(".band .top").boundingBox(),
    page.locator(".band .brand").boundingBox(),
    page.locator("h1").count(),
  ]);
  return {
    top: top?.height ?? 0,
    brandTop: brand?.y ?? 0,
    titles,
  };
}

async function signInAsAnother(page: Page, name: string): Promise<void> {
  await page.context().clearCookies();
  await signInAs(page, name);
}

/**
Signs the next screen in as its person.
*/
async function passPerson(page: Page, person: string, current: string): Promise<string> {
  if (person !== current) await signInAsAnother(page, person);
  return person;
}

interface Screen {
  readonly name: string;
  /**
  The person to sign in as. The sign-in page is not here: it has a head of its own and no menu.
  */
  readonly person: string;
  readonly show: (page: Page) => Promise<void>;
}

const NOBODY = "";

const SCREENS: readonly Screen[] = [
  {
    name: "self",
    person: "Анна Берёзова",
    show: async (page) => {
      await page.goto("/my/rating");
      await ready(page);
    },
  },
  {
    name: "group",
    person: "Виктор Озеров",
    show: async (page) => {
      await page.goto("/group");
    },
  },
  { name: "lead", person: "Виктор Озеров", show: (page) => openRating(page, "Мария Снегова") },
  {
    name: "period",
    person: "Нина Полевая",
    show: async (page) => {
      await page.goto("/admin");
    },
  },
  {
    name: "teams",
    person: "Нина Полевая",
    show: async (page) => {
      await page.goto("/admin/teams");
    },
  },
  {
    name: "analysis",
    person: "Нина Полевая",
    show: async (page) => {
      await page.goto("/admin/analysis");
    },
  },
  {
    name: "analysis-person",
    person: "Нина Полевая",
    show: async (page) => {
      await openAnalysis(page, "Анна Берёзова");
      await expect(page.locator(".al-det")).toBeVisible();
    },
  },
  {
    name: "journal",
    person: "Нина Полевая",
    show: async (page) => {
      await page.goto("/admin/journal");
    },
  },
];

for (const width of [1440, 768, 360]) {
  test(`the menu and the title of every screen stand at one place at ${String(width)} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    const shapes = new Map<string, Shape>();
    let signedIn = NOBODY;
    for (const { name, person, show } of SCREENS) {
      signedIn = await passPerson(page, person, signedIn);
      await show(page);
      shapes.set(name, await shape(page));
    }
    expectOneHeight(shapes, width);
  });
}

/**
A wide screen folds a long menu into a second line, so there the screens of one person agree;
on a phone the screens of every person agree.
*/
function expectOneHeight(shapes: ReadonlyMap<string, Shape>, width: number): void {
  const firsts = new Map<string, Shape>();
  for (const { name, person } of SCREENS) {
    const screen = shapes.get(name);
    if (screen === undefined) throw new Error(`${name} was not measured`);
    const group = width === 360 ? NOBODY : person;
    const first = firsts.get(group) ?? screen;
    firsts.set(group, first);
    expectSameShape(screen, first, `${name} at ${String(width)} px`);
  }
}

/**
The menu stands at one place on every screen, and each screen shows exactly one h1 — be it the
band head of an ordinary screen or the stuck head of a sheet.
*/
function expectSameShape(screen: Shape, first: Shape, where: string): void {
  for (const key of ["top", "brandTop"] as const) {
    expect(Math.abs(screen[key] - first[key]), `${key} jumps on ${where}`).toBeLessThanOrEqual(
      TOLERANCE,
    );
  }
  expect(screen.titles, `the title count on ${where} is not one`).toBe(1);
}

/**
The head must leave the phone to the content: the low bar, the way, the title and two lines of
the note fit into 220 px of the 800 px screen even on the deepest screen.
*/
test("on a phone the band stands no higher than 220 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAs(page, "Виктор Озеров");
  await openRating(page, "Мария Снегова");
  const band = await page.locator(".band").boundingBox();
  expect(band?.height ?? 0, "the band is higher than 220 px at 360 px").toBeLessThanOrEqual(220);
});

/**
The screen of a person repeats neither the section nor the name above the title: the way back is
the button of the list.
*/
test("the analysis of a person names the way back once", async ({ page }) => {
  await signInAs(page, "Нина Полевая");
  await page.goto("/admin/analysis");
  await openAnalysis(page, "Анна Берёзова");
  const crumbs = page.getByRole("navigation", { name: "Хлебные крошки" });
  await expect(crumbs.locator("*")).toHaveCount(0);
  await page.getByRole("link", { name: "← Все люди" }).click();
  await expect(page).toHaveURL(/\/admin\/analysis$/u);
});

const PEOPLE = ["Анна Берёзова", "Виктор Озеров", "Нина Полевая"] as const;

/**
The boxes of the menu links, in the order of the menu.
*/
async function linkBoxes(page: Page): Promise<{ left: number; right: number; height: number }[]> {
  return page.locator(".band .nav a").evaluateAll((links) =>
    links.map((link) => {
      const { left, right, height } = link.getBoundingClientRect();
      return { left, right, height };
    }),
  );
}

/**
On a wide screen the menu is one line and hides nothing behind the edge.
*/
for (const width of [1200, 1280, 1440]) {
  test(`every menu link of every role is in sight at ${String(width)} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const person of PEOPLE) {
      await signInAsAnother(page, person);
      await ready(page);
      const links = await linkBoxes(page);
      expect(links.length, `${person} has no menu`).toBeGreaterThan(0);
      for (const { left, right } of links) {
        expect(left, `a link of ${person} is cut off on the left`).toBeGreaterThanOrEqual(0);
        expect(right, `a link of ${person} is cut off on the right`).toBeLessThanOrEqual(width);
      }
      const hidden = await page
        .locator(".band .nav")
        .evaluate((menu) => menu.scrollWidth - menu.clientWidth);
      expect(hidden, `the menu of ${person} hides a part of itself`).toBeLessThanOrEqual(1);
    }
  });
}

/**
On a narrow screen the menu folds under one button: folded it takes no room, opened it shows
every link whole and high enough for a finger.
*/
for (const width of [360, 768]) {
  test(`the menu of every role opens from one button at ${String(width)} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const person of PEOPLE) {
      await signInAsAnother(page, person);
      const nav = page.locator(".band .nav");
      await expect(nav).toBeHidden();
      await page.getByRole("button", { name: "Меню" }).click();
      await expect(nav).toBeVisible();
      const links = await linkBoxes(page);
      expect(links.length, `${person} has no menu`).toBeGreaterThan(0);
      for (const { left, right, height } of links) {
        expect(left, `a link of ${person} is cut off on the left`).toBeGreaterThanOrEqual(0);
        expect(right, `a link of ${person} is cut off on the right`).toBeLessThanOrEqual(width);
        expect(height, `a link of ${person} is too low for a finger`).toBeGreaterThanOrEqual(44);
      }
    }
  });
}

for (const who of ["Денис Полянский", "Виктор Озеров, лид", "Нина Полевая, администратор"]) {
  test(`at 360 with the font at 160 % the menu names ${who} whole and closes`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await signInAs(page, who.replace(/,.*/u, ""));
    await page.addStyleTag({ content: "html { font-size: 160% }" });
    await page.getByRole("button", { name: "Меню" }).click();
    const name = page.locator(".band .who");
    await expect(name).toHaveText(who);
    expect(await page.locator(".band").evaluateAll(tornWords), "torn words").toEqual([]);
    await expect(page.getByRole("button", { name: "Выйти" })).toBeInViewport({ ratio: 1 });
    expect(await horizontalOverflow(page), "the head is wider than the screen").toBe(0);
    await page.getByRole("button", { name: "Закрыть" }).click();
    await expect(page.locator(".band .nav")).toBeHidden();
  });
}
