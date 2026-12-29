import { expect, type Page } from "@playwright/test";

const HISTORY_SELECTOR = "#sheet-history";
const CONTROL_SELECTOR = "#sheet-history button:visible, #sheet-history summary:visible";
const MIN_CONTROL_HEIGHT_PX = 44;

/**
Result of measuring every control inside the history: how many are
visible and compact "tag WxH" notes (never the text content) for the
visible ones shorter than the touch target.
*/
interface ControlAudit {
  readonly visibleControls: number;
  readonly tooShort: readonly string[];
}

interface FrameAudit {
  readonly scrollWidth: number;
  readonly clientWidth: number;
  readonly historyLeft: number;
  readonly historyRight: number;
}

/**
Measures controls in the browser in one pass and returns the violation
list directly from evaluateAll, so no page text crosses into the test.
*/
async function auditControls(page: Page): Promise<ControlAudit> {
  return page.locator(CONTROL_SELECTOR).evaluateAll((nodes, minHeight: number) => {
    const tooShort: string[] = [];
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      if (rect.height < minHeight) {
        tooShort.push(
          `${node.tagName.toLowerCase()} ${Math.round(rect.width)}x${Math.round(rect.height)}`,
        );
      }
    }
    return { tooShort, visibleControls: nodes.length };
  }, MIN_CONTROL_HEIGHT_PX);
}

// Read the horizontal geometry of the page and the history box.
async function auditFrame(page: Page): Promise<FrameAudit> {
  return page.locator(HISTORY_SELECTOR).evaluate((panel) => {
    const root = panel.ownerDocument.documentElement;
    const rect = panel.getBoundingClientRect();
    return {
      scrollWidth: Math.max(root.scrollWidth, panel.ownerDocument.body.scrollWidth),
      clientWidth: root.clientWidth,
      historyLeft: rect.left,
      historyRight: rect.right,
    };
  });
}

/**
Proves the revision history stays readable at its fixed width:
every visible button and summary inside #sheet-history is at least
44px tall, at least one such control is visible, the page has no
horizontal scroll, and the history box stays inside the client width.
Assumes the history is already open with at least two revisions,
its details rendered, and the first record expanded.
*/
export async function checkRevisionWidth(page: Page): Promise<void> {
  await expect(page.locator(HISTORY_SELECTOR)).toBeVisible();
  const controls = await auditControls(page);
  expect(controls.visibleControls, "history shows no visible controls").toBeGreaterThan(0);
  expect([...controls.tooShort], `controls below ${MIN_CONTROL_HEIGHT_PX}px height`).toEqual([]);
  const frame = await auditFrame(page);
  expect(frame.scrollWidth, "page scrolls horizontally").toBeLessThanOrEqual(frame.clientWidth);
  expect(frame.historyLeft, "history starts left of the client edge").toBeGreaterThanOrEqual(0);
  expect(frame.historyRight, "history passes the client edge").toBeLessThanOrEqual(
    frame.clientWidth,
  );
}
