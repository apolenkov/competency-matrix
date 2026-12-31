import { expect, type Page } from "@playwright/test";

export const DESKTOP = { name: "1440", width: 1440, text: 100 };
export const PHONE = { name: "360", width: 360, text: 100 };
export const LARGE_PHONE_TEXT = { name: "360-large", width: 360, text: 160 };

/**
The page may fit while a row sticks out of its card. An open window lies over the page, not in the card.
*/
export function outsideOfCards(page: Page): Promise<string[]> {
  return page.locator(".card *:not(dialog, dialog *)").evaluateAll((elements) =>
    elements
      .filter((element) => {
        const edge = element.closest(".card")?.getBoundingClientRect().right ?? 0;
        return element.getBoundingClientRect().right > edge + 1;
      })
      .map((element) => element.tagName + "." + (element.getAttribute("class") ?? "")),
  );
}

/**
Runs in the browser. A word of Russian or Latin letters on two lines is a name squeezed into a
narrow column. Words that the eye does not see are not torn: a hidden sizing line or a hint.
*/
export function tornWords(areas: Element[]): string[] {
  return areas
    .flatMap((area) => [area, ...area.querySelectorAll("*")])
    .filter((element) => element.checkVisibility({ visibilityProperty: true }))
    .flatMap((element) => [...element.childNodes])
    .filter((node) => node.nodeName === "#text")
    .flatMap((node) =>
      (node.textContent ?? "")
        .matchAll(/[a-zа-яё]{2,}/giu)
        .filter(({ 0: word, index }) => {
          const range = new Range();
          range.setStart(node, index);
          range.setEnd(node, index + word.length);
          return new Set(Array.from(range.getClientRects(), ({ top }) => Math.round(top))).size > 1;
        })
        .map(([word]) => word)
        .toArray(),
    );
}

/**
The body's width excludes the reserved scrollbar gutter, unlike the root clientWidth.
*/
export function horizontalOverflow(page: Page): Promise<number> {
  return page
    .locator("html")
    .evaluate((root) => root.scrollWidth - root.ownerDocument.body.clientWidth);
}

export async function checkTabs(page: Page, name: string): Promise<void> {
  const tabs = page.locator(".tabs a");
  const width = page.viewportSize()?.width ?? 0;
  const ends = await tabs.evaluateAll((links) =>
    links.map((link) => Math.ceil(link.getBoundingClientRect().right)),
  );
  expect
    .soft(
      ends.filter((end) => end > width),
      `${name} has a tab past the edge`,
    )
    .toEqual([]);
}

export function tapProblems(page: Page): Promise<string[]> {
  return page
    .locator(
      ".band a, .band button, .shead a, .shead button, main a, main button, main input, main textarea, main select, main summary, .sfoot button",
    )
    .evaluateAll((elements) => {
      const minimum = 44;
      const preview = 30;
      return elements
        .filter((element) => {
          const style = element.ownerDocument.defaultView?.getComputedStyle(element);
          if (
            style === undefined ||
            element.getClientRects().length === 0 ||
            style.visibility === "hidden"
          )
            return false;
          const label = element.matches('input[type="checkbox"], input[type="radio"]')
            ? element.closest("label")
            : null;
          const hit = label !== null && Object.is(label.control, element) ? label : element;
          const box = hit.getBoundingClientRect();
          return box.height < minimum || box.width < minimum;
        })
        .map((element) => `${element.tagName}:${element.textContent.slice(0, preview)}`);
    });
}

export async function checkFrame(page: Page, name: string): Promise<void> {
  const shifts = await page.locator("main.wrap, .band .wrap").evaluateAll((frames) =>
    frames
      .filter((frame) => {
        const root = frame.ownerDocument.documentElement;
        const size = root.ownerDocument.defaultView?.getComputedStyle(root).fontSize ?? "";
        const body = frame.ownerDocument.body.getBoundingClientRect();
        const maxRem = 80;
        const width = Math.min(body.width, maxRem * Number(size.replace("px", "")));
        const box = frame.getBoundingClientRect();
        return (
          Math.abs(box.width - width) > 1 ||
          Math.abs(box.left - body.left - (body.width - width) / 2) > 1
        );
      })
      .map((frame) => frame.getAttribute("class")),
  );
  expect.soft(shifts, `${name} shifted page margins`).toEqual([]);
}

function overlappingLabels(groups: Element[]): string[] {
  return groups.flatMap((group) => {
    const labels = [...group.children].filter((child) =>
      child.checkVisibility({ visibilityProperty: true }),
    );
    return labels.flatMap((label, index) => {
      const box = label.getBoundingClientRect();
      return labels
        .slice(index + 1)
        .filter((other) => {
          const next = other.getBoundingClientRect();
          return (
            Math.min(box.right, next.right) > Math.max(box.left, next.left) + 1 &&
            Math.min(box.bottom, next.bottom) > Math.max(box.top, next.top) + 1
          );
        })
        .map((other) => [group.className, label.textContent, other.textContent].join(" / "));
    });
  });
}

export async function checkLabels(page: Page, name: string): Promise<void> {
  const groups = page.locator(".al-axis, .al-head, .tabs, .rl-tphead, .pl-switch, .pl-filters");
  expect
    .soft(await groups.evaluateAll(overlappingLabels), `${name} overlapping labels`)
    .toEqual([]);
  const cut = await page.locator(".band *, main *, .shead *, .sfoot *").evaluateAll((elements) =>
    elements
      .filter((element) => {
        if (element.scrollWidth <= element.clientWidth) return false;
        const style = element.ownerDocument.defaultView?.getComputedStyle(element);
        const isVisible = style?.clipPath !== "inset(50%)";
        return isVisible && (style?.textOverflow === "ellipsis" || style?.overflowX === "hidden");
      })
      .map((element) => element.getAttribute("class")),
  );
  expect.soft(cut, `${name} clipped labels`).toEqual([]);
}

export async function checkChoices(page: Page, name: string): Promise<void> {
  const lists = page.locator(".pf-grid select");
  const cut = await lists.evaluateAll((fields) => {
    const canvas = fields[0]?.ownerDocument.createElement("canvas").getContext("2d");
    function isClipped(field: Element, option: string): boolean {
      const style = field.ownerDocument.defaultView?.getComputedStyle(field);
      if (!style || !canvas) return true;
      canvas.font = style.font;
      const padding =
        Number(style.paddingLeft.replace("px", "")) + Number(style.paddingRight.replace("px", ""));
      return canvas.measureText(option).width + padding > field.clientWidth;
    }
    return fields.flatMap((field) => {
      const option = field.querySelector("option:checked")?.textContent ?? "";
      const caption = field.parentElement?.querySelector(":scope.pf-choice > span");
      const box = field.getBoundingClientRect();
      if (!caption) return isClipped(field, option) ? option : [];
      const label = caption.getBoundingClientRect();
      const isInside =
        label.top >= box.top - 1 &&
        label.bottom <= box.bottom + 1 &&
        caption.scrollWidth <= caption.clientWidth &&
        caption.textContent === option;
      return isInside ? [] : option;
    });
  });
  expect.soft(cut, `${name} clipped selections`).toEqual([]);
}

/**
How far the drawn arrow of every visible list stands from the right edge of its frame.
*/
export function arrowGaps(page: Page): Promise<number[]> {
  return page.locator(".pl-bar select:visible").evaluateAll((lists) =>
    lists.map((list) => {
      const arrow = list.parentElement?.querySelector("svg")?.getBoundingClientRect();
      return Math.round(list.getBoundingClientRect().right - (arrow?.right ?? 0));
    }),
  );
}

/**
How far the middle of the state stands from the middle of its line on a wide screen.
*/
export function stateShifts(page: Page): Promise<number[]> {
  return page.locator(".pl-row .pl-line").evaluateAll((lines) =>
    lines.map((line) => {
      const [own, state] = [line, line.querySelector(":scope > .pl-states")].map((part) =>
        part?.getBoundingClientRect(),
      );
      return own === undefined || state === undefined
        ? NaN
        : Math.round(own.top + own.height / 2 - state.top - state.height / 2);
    }),
  );
}
