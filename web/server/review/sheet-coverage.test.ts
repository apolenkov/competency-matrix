import assert from "node:assert/strict";
import test from "node:test";

import type { SheetEntry } from "../../contract/sheet-history.ts";
import { isCompleteSheet } from "./sheet-coverage.ts";

function row(skillId: string, value: number | null, note = ""): SheetEntry {
  return { skillId, name: skillId.toUpperCase(), value, note };
}

test("a sheet where every required skill carries an answer is complete", () => {
  const entries = [row("a", 3), row("b", 1), row("c", 2)];
  assert.equal(isCompleteSheet(["a", "b", "c"], entries), true);
});

test("zero counts as an answer on a required row", () => {
  assert.equal(isCompleteSheet(["a", "b"], [row("a", 0), row("b", 0)]), true);
});

test("every answer between zero and three passes on required rows", () => {
  const required = ["a", "b", "c", "d"];
  const entries = [row("a", 0), row("b", 1), row("c", 2), row("d", 3)];
  assert.equal(isCompleteSheet(required, entries), true);
});

test("unanswered extra rows are allowed and entry order does not matter", () => {
  const entries = [row("extra", null), row("b", 1), row("extra-two", 3), row("a", 2)];
  assert.equal(isCompleteSheet(["a", "b"], entries), true);
});

test("a note without a value does not make a required row complete", () => {
  const entries = [row("a", 2), row("b", null, "нужно уточнить у коллеги")];
  assert.equal(isCompleteSheet(["a", "b"], entries), false);
});

test("a required row missing from the entries keeps the sheet incomplete", () => {
  assert.equal(isCompleteSheet(["a", "b"], [row("a", 1)]), false);
  assert.equal(isCompleteSheet(["a"], []), false);
});

test("an empty required list is never complete", () => {
  assert.equal(isCompleteSheet([], []), false);
  assert.equal(isCompleteSheet([], [row("a", 1)]), false);
});

test("duplicate ids make the sheet incomplete even when both rows are answered", () => {
  assert.equal(isCompleteSheet(["a", "b"], [row("a", 1), row("a", 2), row("b", 3)]), false);
});

test("duplicate ids among extra rows alone also make the sheet incomplete", () => {
  const entries = [row("a", 1), row("extra", null), row("extra", 2)];
  assert.equal(isCompleteSheet(["a"], entries), false);
});

test("an entry with an empty id makes the sheet incomplete", () => {
  assert.equal(isCompleteSheet(["a"], [row("a", 1), row("", null)]), false);
});

test("a fractional or out-of-range answer on a required row keeps the sheet incomplete", () => {
  assert.equal(isCompleteSheet(["a"], [row("a", 1.5)]), false);
  assert.equal(isCompleteSheet(["a"], [row("a", 4)]), false);
  assert.equal(isCompleteSheet(["a"], [row("a", -1)]), false);
});
