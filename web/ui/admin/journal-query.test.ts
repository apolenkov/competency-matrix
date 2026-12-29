import assert from "node:assert/strict";
import test from "node:test";

import {
  filterJournalRows,
  isFirstView,
  type JournalLikeRow,
  journalQueryOf,
  type JournalView,
  pageOfRows,
  parseJournalQuery,
} from "./journal-query.ts";

function entry(over: Partial<JournalLikeRow> = {}): JournalLikeRow {
  return {
    whoId: "a1",
    persons: ["a1"],
    action: "период открыт",
    isView: false,
    ...over,
  };
}

function view(query: string): JournalView {
  return parseJournalQuery(new URLSearchParams(query));
}

const NOTHING = view("");

test("the address holds the chosen person, action and page", () => {
  assert.deepEqual(view("person=p7&action=вход&actions=1&page=3"), {
    person: "p7",
    action: "вход",
    onlyActions: true,
    page: 3,
  });
  assert.deepEqual(NOTHING, { person: "", action: "", onlyActions: false, page: 1 });
  assert.equal(view("page=-1").page, 1);
});

test("the address of the screen carries nothing but the chosen filters", () => {
  assert.equal(journalQueryOf(NOTHING), "");
  assert.equal(
    journalQueryOf({ person: "p7", action: "", onlyActions: true, page: 2 }),
    "?person=p7&actions=1&page=2",
  );
  assert.equal(isFirstView(NOTHING), true);
  assert.equal(isFirstView({ person: "", action: "", onlyActions: false, page: 2 }), false);
});

test("the address round trips through the query of the next press", () => {
  const chosen = view("person=p7&page=2");
  const next: JournalView = { ...chosen, person: "", action: "вход", page: 1 };
  const written = journalQueryOf(next).slice(1);
  assert.deepEqual(view(written), next);
});

test("the filters cut views out and keep the decisions with their person", () => {
  const rows = [
    entry({ action: "вход" }),
    entry({ whoId: "b2", persons: ["b2", "a1"], action: "просмотр оценок", isView: true }),
    entry({ action: "период открыт" }),
  ];
  assert.equal(filterJournalRows(rows, NOTHING).length, 3);
  assert.equal(filterJournalRows(rows, view("actions=1")).length, 2);
  assert.equal(filterJournalRows(rows, view("person=b2")).length, 1);
  assert.equal(filterJournalRows(rows, view("action=вход&actions=1")).length, 1);
  assert.equal(filterJournalRows(rows, view("action=просмотр+оценок")).length, 1);
});

test("fifty records to a page, the page beyond the last falls back to the last one", () => {
  const rows = Array.from({ length: 51 }, (_, index) => entry({ action: `а${String(index)}` }));
  const first = pageOfRows(rows, 50, 1);
  assert.deepEqual([first.page, first.pages, first.rows.length], [1, 2, 50]);
  assert.equal(pageOfRows(rows, 50, 2).rows.length, 1);
  assert.deepEqual([pageOfRows(rows, 50, 9).page, pageOfRows(rows, 50, 9).rows.length], [2, 1]);
  const none = pageOfRows([], 50, 1);
  assert.deepEqual([none.page, none.pages, none.rows.length], [1, 1, 0]);
});

test("the journal address holds both filters and knows when it is empty", () => {
  const chosen = { ...NOTHING, person: "п 1", action: "вход" };
  assert.equal(isFirstView(NOTHING), true);
  assert.equal(isFirstView(chosen), false);
  assert.equal(isFirstView({ ...NOTHING, action: "вход" }), false);
  assert.equal(isFirstView({ ...NOTHING, person: "п 1" }), false);
  assert.deepEqual(view(journalQueryOf(chosen)), chosen);
  assert.equal(journalQueryOf(NOTHING), "");
});

test("paging a filtered journal preserves both filters and excludes views before slicing", () => {
  const row = entry({ whoId: "п 1", action: "обновление" });
  const match = Array.from({ length: 51 }, (_, index) => ({ ...row, index }));
  const rows = [
    { ...row, index: -1, isView: true },
    { ...row, index: -2, action: "вход" },
    { ...row, index: -3, whoId: "другой" },
    ...match,
  ];
  const chosen = { person: "п 1", action: "обновление", onlyActions: true, page: 2 };
  const restored = view(journalQueryOf(chosen));
  const result = pageOfRows(filterJournalRows(rows, restored), 50, restored.page);
  assert.deepEqual(result, { rows: match.slice(50), page: 2, pages: 2 });
});
