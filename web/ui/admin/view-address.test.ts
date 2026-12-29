import assert from "node:assert/strict";
import test from "node:test";

import {
  type AnalysisAddress,
  analysisHref,
  FIRST_VIEW,
  isFirstView,
  listHref,
  parseDiff,
  parseView,
  type ViewState,
} from "./model.ts";

test("the address of the analysis holds the chosen person, filter, search and order", () => {
  assert.deepEqual(parseView({}), FIRST_VIEW);
  assert.deepEqual(parseView({ filter: "gap", q: "иван", sort: "points:asc" }), {
    filter: "gap",
    query: "иван",
    order: { by: "points", isAscending: true },
  });
  assert.deepEqual(parseView({ filter: "none", sort: "verdict:asc" }), {
    filter: "none",
    query: "",
    order: { by: "verdict", isAscending: true },
  });
  // What the address does not know, the list decides on its own.
  assert.deepEqual(parseView({ filter: "nope", sort: "nope:up", q: ["a", "b"] }), FIRST_VIEW);
  // Every chosen thing counts: only the first look of the list has nothing chosen.
  assert.equal(isFirstView(FIRST_VIEW), true);
  assert.equal(isFirstView({ ...FIRST_VIEW, filter: "gap" }), false);
  assert.equal(isFirstView({ ...FIRST_VIEW, query: "иван" }), false);
  assert.equal(
    isFirstView({ ...FIRST_VIEW, order: { by: "differences", isAscending: false } }),
    false,
  );
  assert.equal(isFirstView({ ...FIRST_VIEW, order: { by: "points", isAscending: true } }), false);
});

test("only known filter and sort values can be selected from the address", () => {
  assert.deepEqual(parseView({ filter: "constructor", sort: "toString:asc" }), FIRST_VIEW);
  assert.equal(parseDiff("constructor"), "diff");
});

test("the address round-trips the screen: back and refresh return to the same place", () => {
  const view = {
    filter: "gap",
    query: "иван",
    order: { by: "differences", isAscending: false },
  } satisfies ViewState;
  const address = { review: "r 1", view, diff: "lead" } satisfies AnalysisAddress;
  const parameters = new URL(analysisHref(address), "https://x").searchParams;
  assert.equal(parameters.get("review"), "r 1");
  assert.deepEqual(parseView(Object.fromEntries(parameters)), view);
  assert.equal(parseDiff(parameters.get("diff")), "lead");
  // An empty address names nothing.
  assert.equal(analysisHref({}), "/admin/analysis");
  assert.equal(listHref(FIRST_VIEW), "/admin/analysis");
  assert.equal(
    analysisHref({ view: { ...FIRST_VIEW, filter: "none" } }),
    "/admin/analysis?filter=none",
  );
  // The crumb and the back go to the list: the filters stay, the person leaves.
  const crumb = new URL(listHref(view), "https://x").searchParams;
  assert.equal(crumb.has("review"), false);
  assert.deepEqual(parseView(Object.fromEntries(crumb)), view);
});

test("one filter of the comparison reads from the address, the rest keeps its first", () => {
  assert.equal(parseDiff(undefined), "diff");
  assert.equal(parseDiff("diff"), "diff");
  assert.equal(parseDiff("self"), "self");
  assert.equal(parseDiff("lead"), "lead");
  assert.equal(parseDiff("nope"), "diff");
  assert.equal(parseDiff(["self"]), "diff");
});
