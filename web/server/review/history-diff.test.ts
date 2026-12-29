import assert from "node:assert/strict";
import test from "node:test";

import type { EntryDelta, SheetEntry } from "../../contract/sheet-history.ts";
import { compareEntries } from "./history-diff.ts";

/**
The answer part of a row: its numeric value and its free-text note.
*/
interface RowAnswer {
  readonly value: number | null;
  readonly note: string;
}

function entry(skillId: string, name: string, answer: RowAnswer): SheetEntry {
  return { skillId, name, value: answer.value, note: answer.note };
}

// A changed row is reported as the pair of full rows, keyed by the skill.
// The rename-with-changed-value test below pins that the reported name is
// taken from the after row.
function delta(before: SheetEntry, after: SheetEntry): EntryDelta {
  return { skillId: after.skillId, name: after.name, before, after };
}

test("a zero value and an empty value are different answers", () => {
  const zero = entry("s1", "Pump check", { value: 0, note: "" });
  const empty = entry("s1", "Pump check", { value: null, note: "" });
  assert.deepEqual(compareEntries([zero], [empty]), [delta(zero, empty)]);
  assert.deepEqual(compareEntries([empty], [zero]), [delta(empty, zero)]);
});

test("an unchanged zero or an unchanged empty value is not a change", () => {
  assert.deepEqual(
    compareEntries(
      [entry("s1", "Pump check", { value: 0, note: "" })],
      [entry("s1", "Pump check", { value: 0, note: "" })],
    ),
    [],
  );
  assert.deepEqual(
    compareEntries(
      [entry("s1", "Pump check", { value: null, note: "" })],
      [entry("s1", "Pump check", { value: null, note: "" })],
    ),
    [],
  );
});

test("a note that differs only in spaces is a change", () => {
  const plain = entry("s1", "Pump check", { value: 1, note: "done" });
  const trailingSpace = entry("s1", "Pump check", { value: 1, note: "done " });
  assert.deepEqual(compareEntries([plain], [trailingSpace]), [delta(plain, trailingSpace)]);

  const leadingSpace = entry("s1", "Pump check", { value: 1, note: " done" });
  assert.deepEqual(compareEntries([plain], [leadingSpace]), [delta(plain, leadingSpace)]);

  const oneSpace = entry("s1", "Pump check", { value: 1, note: " " });
  const twoSpaces = entry("s1", "Pump check", { value: 1, note: "  " });
  assert.deepEqual(compareEntries([oneSpace], [twoSpaces]), [delta(oneSpace, twoSpaces)]);
});

test("one row with both a value change and a note change yields a single delta", () => {
  const beforeRow = entry("s1", "Relay test", { value: 2, note: "old note" });
  const afterRow = entry("s1", "Relay test", { value: 3, note: "new note" });
  const keptBefore = entry("s2", "Ground loop", { value: 1, note: "ok" });
  const keptAfter = entry("s2", "Ground loop", { value: 1, note: "ok" });
  assert.deepEqual(compareEntries([beforeRow, keptBefore], [afterRow, keptAfter]), [
    delta(beforeRow, afterRow),
  ]);
});

test("deltas come out in the order of the after list", () => {
  const aBefore = entry("a", "Alpha", { value: 1, note: "" });
  const bBefore = entry("b", "Beta", { value: 2, note: "" });
  const cBefore = entry("c", "Gamma", { value: 3, note: "" });
  const aAfter = entry("a", "Alpha", { value: 9, note: "" });
  const bAfter = entry("b", "Beta", { value: 2, note: "" });
  const cAfter = entry("c", "Gamma", { value: 8, note: "" });
  assert.deepEqual(compareEntries([aBefore, bBefore, cBefore], [cAfter, bAfter, aAfter]), [
    delta(cBefore, cAfter),
    delta(aBefore, aAfter),
  ]);
});

test("a renamed row with the same value and note is not a change", () => {
  assert.deepEqual(
    compareEntries(
      [entry("s1", "Old label", { value: 4, note: "note" })],
      [entry("s1", "New label", { value: 4, note: "note" })],
    ),
    [],
  );
});

test("a renamed row with a changed value yields a delta named from the after row", () => {
  const beforeRow = entry("s1", "Old label", { value: 4, note: "note" });
  const afterRow = entry("s1", "New label", { value: 5, note: "note" });
  // The expected delta carries only the after name, so a delta built from the
  // before name would fail here.
  assert.deepEqual(compareEntries([beforeRow], [afterRow]), [delta(beforeRow, afterRow)]);
});

test("a skill present on only one side voids the whole comparison", () => {
  const s1 = entry("s1", "Alpha", { value: 1, note: "" });
  const s2 = entry("s2", "Beta", { value: 2, note: "" });
  const s3 = entry("s3", "Gamma", { value: 3, note: "" });
  assert.equal(compareEntries([s1, s2], [s1]), null);
  assert.equal(compareEntries([s1], [s1, s2]), null);
  // Equal length hides the drop and the add, so this must be null as well.
  assert.equal(compareEntries([s1, s2], [s1, s3]), null);
});

test("a skill id made only of spaces voids the comparison on either side", () => {
  const spaced = entry(" ".repeat(3), "Alpha", { value: 1, note: "" });
  const real = entry("s1", "Beta", { value: 2, note: "" });
  assert.equal(compareEntries([spaced], [spaced]), null);
  assert.equal(compareEntries([real], [spaced]), null);
  assert.equal(compareEntries([spaced], [real]), null);
});

test("duplicate skill ids void the comparison even when both lists have equal length", () => {
  const s1 = entry("s1", "Alpha", { value: 1, note: "" });
  const s2 = entry("s2", "Beta", { value: 2, note: "" });
  assert.equal(compareEntries([s1, s1], [s1, s2]), null);
  assert.equal(compareEntries([s1, s2], [s2, s2]), null);
  assert.equal(compareEntries([s1, s1], [s2, s2]), null);
});

test("empty lists produce no deltas", () => {
  assert.deepEqual(compareEntries([], []), []);
});

test("a reordered list without real changes produces no deltas", () => {
  assert.deepEqual(
    compareEntries(
      [
        entry("a", "Alpha", { value: 1, note: "" }),
        entry("b", "Beta", { value: null, note: "done" }),
        entry("c", "Gamma", { value: 0, note: "" }),
      ],
      [
        entry("c", "Gamma", { value: 0, note: "" }),
        entry("a", "Alpha", { value: 1, note: "" }),
        entry("b", "Beta", { value: null, note: "done" }),
      ],
    ),
    [],
  );
});
