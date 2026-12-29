import type { Page } from "@playwright/test";

interface Line {
  readonly text: string;
  readonly owner: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/**
Runs in the browser. Every visible line of text with its place. The height is that of the letters, not of the
line: two lines of one paragraph never meet. A text cut by its own box counts only as far as it is seen.
*/
function linesIn(elements: Element[]): Line[] {
  return elements
    .filter((element) => element.checkVisibility({ visibilityProperty: true }))
    .flatMap((element, owner) => {
      const { fontSize, overflowX } = getComputedStyle(element);
      const end = element.getBoundingClientRect().right;
      const edge = overflowX === "visible" ? Infinity : end;
      const half = Number(fontSize.replace("px", "")) / 2;
      return [...element.childNodes]
        .filter((node) => node.nodeName === "#text")
        .flatMap((node) => {
          const text = node.textContent?.trim() ?? "";
          const range = new Range();
          range.selectNodeContents(node);
          const rects = text === "" ? [] : [...range.getClientRects()];
          return rects.map((rect) => {
            const middle = (rect.top + rect.bottom) / 2;
            const sides = { left: rect.left, right: Math.min(rect.right, edge) };
            return { text, owner, ...sides, top: middle - half, bottom: middle + half };
          });
        });
    });
}

const TOUCH = 3;

function isOver(a: Line, b: Line): boolean {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return a.owner < b.owner && width > TOUCH && height > TOUCH;
}

/**
The pairs of texts that stand over each other on the screen.
*/
export async function overlaps(page: Page): Promise<string[]> {
  const lines = await page.locator("body *").evaluateAll(linesIn);
  return lines.flatMap((a) =>
    lines.filter((b) => isOver(a, b)).map((b) => `${a.text} × ${b.text}`),
  );
}
