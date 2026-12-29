import { type Page, test } from "@playwright/test";

interface Timing {
  readonly origin: number;
  readonly loaded: number | null;
}

/**
Navigation can replace the document during either observation.
*/
function navigationTiming(): Timing {
  const navigation = performance.getEntriesByType("navigation")[0];
  const loaded =
    navigation instanceof PerformanceNavigationTiming ? navigation.domContentLoadedEventEnd : 0;
  return { origin: performance.timeOrigin, loaded: loaded > 0 ? Math.round(loaded) : null };
}

async function readTiming(page: Page): Promise<Timing | null> {
  try {
    return await page.evaluate(navigationTiming);
  } catch {
    return null;
  }
}

/**
Keep the original waits and failure. Record only durations and the outcome, never page content.
*/
export async function measureContentReady(page: Page, action: () => Promise<void>): Promise<void> {
  const before = await readTiming(page);
  const start = performance.now();
  let isReady = false;
  try {
    await action();
    isReady = true;
  } finally {
    const elapsedMs = Math.round(performance.now() - start);
    const after = await readTiming(page);
    const loadedMs =
      before === null || after === null || before.origin === after.origin ? null : after.loaded;
    try {
      await test.info().attach("content-ready", {
        body: JSON.stringify({ elapsedMs, isReady, loadedMs }),
        contentType: "application/json",
      });
    } catch {
      // A failed diagnostic must never replace the original assertion.
    }
  }
}
