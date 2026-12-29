import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const APP = import.meta.dirname;

function source(file: string): string {
  return readFileSync(path.join(APP, file), "utf8");
}

// Redirect-only addresses have no screen. The sign-in flow has a separate layout.
function isScreen(file: string): boolean {
  if (path.basename(file) !== "page.tsx") return false;
  const page = source(file);
  return !page.includes("redirect(") || /return\s*\(?\s*</u.test(page);
}

/**
The loader with the parts it shares inside the app; what the skeleton looks like is checked in the browser.
*/
function loaderSource(file: string): string {
  const own = source(file);
  const parts = own
    .matchAll(/from "(\.[^"]+\.tsx)"/gu)
    .map(([, part = ""]) => path.join(path.dirname(file), part))
    .filter((part) => !part.startsWith(".."))
    .toArray();
  return [own, ...parts.map((part) => source(part))].join("\n");
}

test("every signed-in screen has its own loading skeleton beside the page", () => {
  const files = readdirSync(APP, { recursive: true, encoding: "utf8" }).filter(
    (file) => !file.startsWith("sign-in/"),
  );
  const pages = files.filter((file) => isScreen(file)).map((file) => path.dirname(file));
  const loaders = files.filter((file) => path.basename(file) === "loading.tsx");
  assert.ok(pages.length > 0);
  assert.deepEqual(new Set(loaders.map((file) => path.dirname(file))), new Set(pages));
  for (const file of loaders) {
    assert.match(loaderSource(file), /<(?:Screen|Sheet)Skeleton\b|SheetSkeleton as default/u, file);
  }
});

test("people and analysis reserve space for the current headings", () => {
  assert.ok(source("admin/people/loading.tsx").includes('sub="Оценены 4 из 7"'));
  assert.ok(source("admin/analysis/loading.tsx").includes('title="Анализ"'));
});
