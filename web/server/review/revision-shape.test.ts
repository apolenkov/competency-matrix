import assert from "node:assert/strict";
import test from "node:test";

import { hasSheetRows } from "./revision-shape.ts";

// Rows only carry the id this check needs, so build them from a plain id list.
function rows(ids: readonly string[]): { readonly skillId: string }[] {
  return ids.map((skillId) => ({ skillId }));
}

test("the same unique ids match in any order", () => {
  assert.equal(hasSheetRows(["a", "b", "c"], rows(["a", "b", "c"])), true);
  assert.equal(hasSheetRows(["a", "b", "c"], rows(["c", "b", "a"])), true);
});

test("a row id missing from the expected list breaks the match", () => {
  assert.equal(hasSheetRows(["a", "b", "c"], rows(["a", "b"])), false);
});

test("an unrelated row id breaks the match even at the same count", () => {
  assert.equal(hasSheetRows(["a", "b"], rows(["a", "b", "d"])), false);
  // Same size, but "d" is not expected: comparing only sizes is not enough.
  assert.equal(hasSheetRows(["a", "b"], rows(["a", "d"])), false);
});

test("a repeated id breaks the match on either side", () => {
  assert.equal(hasSheetRows(["a", "b"], rows(["a", "a", "b"])), false);
  assert.equal(hasSheetRows(["a", "a", "b"], rows(["a", "b"])), false);
});

test("the same repeats on both sides are still not a match", () => {
  assert.equal(hasSheetRows(["a", "a"], rows(["a", "a"])), false);
});

test("a blank or whitespace id breaks the match on either side", () => {
  assert.equal(hasSheetRows(["", "b"], rows(["", "b"])), false);
  assert.equal(hasSheetRows(["a", " "], rows(["a", " "])), false);
});

test("an empty expected list never matches", () => {
  assert.equal(hasSheetRows([], rows(["a"])), false);
  assert.equal(hasSheetRows([], rows([])), false);
});

test("empty or absent rows never match", () => {
  assert.equal(hasSheetRows(["a"], rows([])), false);
  assert.equal(hasSheetRows(["a"], null), false);
});
