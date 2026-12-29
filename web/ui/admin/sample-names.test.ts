// The sample fits the list without a separate dictionary of abbreviations.
import assert from "node:assert/strict";
import test from "node:test";

import { loadCatalog } from "../../../src/io/catalog.ts";

const LONGEST = 32;

test("no name of the catalogue is long in the short lists, and none is mixed with another", () => {
  const names = [...new Set(loadCatalog().skills.map(({ name }) => name))];
  assert.ok(names.every((name) => name.length <= LONGEST));
  assert.equal(names.length, loadCatalog().skills.length);
});
