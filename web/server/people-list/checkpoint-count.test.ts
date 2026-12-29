import assert from "node:assert/strict";
import test from "node:test";

import { incompleteCount } from "./checkpoint-count.ts";

interface Row {
  readonly included: boolean;
  readonly required: readonly string[];
  readonly numeric: ReadonlySet<string>;
}

function row(isIncluded: boolean, required: readonly string[], answered: readonly string[]): Row {
  return { included: isIncluded, required, numeric: new Set<string>(answered) };
}

test("an empty list counts zero", () => {
  assert.equal(incompleteCount([]), 0);
});

test("a covered row with an extra numeric key counts zero", () => {
  const rows: readonly Row[] = [row(true, ["a"], ["a", "b"])];
  assert.equal(incompleteCount(rows), 0);
});

test("a not included row never counts, even with gaps or an empty required", () => {
  const rows: readonly Row[] = [row(false, ["a", "b"], []), row(false, [], ["a"])];
  assert.equal(incompleteCount(rows), 0);
});

test("two missing answers in one included row count one", () => {
  const rows: readonly Row[] = [row(true, ["a", "b"], [])];
  assert.equal(incompleteCount(rows), 1);
});

test("an included row with an empty required counts one as undetermined", () => {
  const rows: readonly Row[] = [row(true, [], ["a", "b"])];
  assert.equal(incompleteCount(rows), 1);
});

test("two incomplete included rows count two", () => {
  const rows: readonly Row[] = [row(true, ["a"], []), row(true, ["b"], ["a"])];
  assert.equal(incompleteCount(rows), 2);
});

test("an extra issued property does not change the count", () => {
  const covered: Row & { readonly issued: boolean } = { ...row(true, ["a"], ["a"]), issued: true };
  const missing: Row & { readonly issued: boolean } = { ...row(true, ["a"], []), issued: true };
  assert.equal(incompleteCount([covered, missing]), 1);
});
