import { expect, type Page } from "@playwright/test";

type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;

interface Fragment {
  readonly box: Box;
  readonly row: number;
  readonly isScore: boolean;
  readonly outside: boolean;
}

// Measure the painted lines, since a word can extend past its grid cell.
function fragments(elements: Element[]): Fragment[] {
  const tolerance = 0.5;
  const roles = [...document.querySelectorAll(".al-role")];
  return elements.flatMap((element) => {
    if (!element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return [];
    const closed = element.closest("details:not([open])");
    if (closed !== null && !closed.querySelector(":scope > summary")?.contains(element)) return [];
    const card = element.closest(".al-det");
    if (card === null) throw new Error("Missing role card");
    const edge = card.getBoundingClientRect();
    const row = roles.indexOf(element.parentElement ?? element);
    const range = new Range();
    range.selectNodeContents(element);
    return [...range.getClientRects()]
      .filter(({ width, height }) => width > 0 && height > 0)
      .map(({ left, right, top, bottom }) => ({
        box: { left, right, top, bottom },
        row,
        isScore: element.matches(".al-num"),
        outside: left < edge.left - tolerance || right > edge.right + tolerance,
      }));
  });
}

function hasOverlap(a: Box, b: Box): boolean {
  const tolerance = 0.5;
  return (
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > tolerance &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > tolerance
  );
}

export async function expectRoleTextFits(page: Page): Promise<void> {
  await expect(page.locator(".al-role")).not.toHaveCount(0);
  const parts = await page
    .locator(
      ".al-role > span:first-child, .al-role > .al-num, .rr-panel .rr-num, .rr-panel .rr-leaders b",
    )
    .evaluateAll(fragments);
  const names = parts.filter((part) => part.row >= 0 && !part.isScore);
  const numbers = parts.filter((part) => part.isScore);
  expect(names.length, "Missing visible role names").toBeGreaterThan(0);
  expect(
    parts.some((part) => part.outside),
    "Text outside the role card",
  ).toBe(false);
  const hasCollision = names.some((name) =>
    numbers.some((score) => score.row === name.row && hasOverlap(name.box, score.box)),
  );
  expect(hasCollision, "Role name overlaps its percentage").toBe(false);
}
