import assert from "node:assert/strict";
import test from "node:test";

import type { LeadSheet } from "../../contract/sheet.ts";
import { ITEM } from "./item.fixtures.ts";
import {
  askNote,
  bulkScopeOf,
  type Closed,
  filledLabel,
  type Filters,
  holdRow,
  isAnswerSent,
  type Item,
  leadBarOf,
  leadFootOf,
  mainShareNote,
  mainSkillWord,
  makeView,
  type Mark,
  type Marks,
  marksOf,
  nextEmptyId,
  pickActive,
  planBulk,
  planCannot,
  revertIds,
  roleProgress,
  rowAfter,
  rowBefore,
  saveTextOf,
  sectionsOf,
  setNote,
  shownRows,
  shownSaveState,
  SIGNED_OUT_TEXT,
  skillWord,
  toChange,
  toggleAllClosed,
  toggleClosed,
  topicId,
  topicNote,
  topicSections,
  type TopicSight,
  undoneNote,
  untouchedSince,
  type View,
} from "./model.ts";

function item(id: string, topic: string, over: Partial<Item> = {}): Item {
  return { ...ITEM, id, topic, name: `${topic} · ${id}`, value: null, ...over };
}

const NBSP = "\u{A0}";
const NO_FILTERS: Filters = { onlyEmpty: false, onlyMain: false };

function marks(entries: readonly (readonly [string, Mark])[]): Marks {
  return new Map(entries);
}

function ids(writes: readonly { readonly id: string }[]): string[] {
  return writes.map((write) => write.id);
}

function visibleIds(items: readonly Item[], view: View): string[] {
  return ids(shownRows(topicSections(items, view)));
}

function heldRows(view: View, rows: readonly { readonly id: string }[]): View {
  let next = view;
  for (const row of rows) next = holdRow(next, row.id);
  return next;
}

function sight(
  onStrip: readonly string[],
  onScreen: readonly string[] = [],
  isBottom = false,
): TopicSight {
  return { onStrip: new Set(onStrip), onScreen: new Set(onScreen), atBottom: isBottom };
}

test("only answered unsent skills carry a mark, and saved ones are marked by hand", () => {
  const items = [
    item("a", "T", { value: 1 }),
    item("b", "T"),
    item("c", "T", { note: "words only", cannotRate: true }),
    item("d", "T", { value: 2, sent: true }),
    item("e", "T", { cannotRate: true }),
  ];
  const marks = marksOf(items, new Map([["a", { value: 1 as const, source: "topic" as const }]]));
  assert.deepEqual(
    [...marks].map(([id, mark]) => [id, mark.value, mark.source]),
    [
      ["a", 1, "topic"],
      ["c", null, "hand"],
      ["e", null, "hand"],
    ],
    "a refusal still without its reason is a mark as well",
  );
});

test("a fill for the group first, then «Не знаю» for the sheet, leaves the twos alone", () => {
  const answered = marks([["a", { value: 2, source: "group" }]]);
  const done = planBulk(answered, ["a", "b"], { scope: "sheet", value: 0, isForce: false });
  assert.equal(done.left, 1);
  assert.deepEqual(done.writes, [{ id: "b", from: null, to: { value: 0, source: "sheet" } }]);
});

test("the finer a mark stands, the fewer fills may write over it", () => {
  const answered = marks([
    ["h", { value: 1, source: "hand" }],
    ["t", { value: 1, source: "topic" }],
    ["g", { value: 1, source: "group" }],
    ["s", { value: 1, source: "sheet" }],
  ]);
  const fromTopic = planBulk(answered, ["h", "t", "g", "s"], {
    scope: "topic",
    value: 3,
    isForce: false,
  });
  assert.deepEqual(
    ids(fromTopic.writes),
    ["t", "g", "s"],
    "a topic fill renews its own rank and below",
  );
  assert.equal(fromTopic.left, 1, "only the hand stands sharper");
  const fromGroup = planBulk(answered, ["h", "t", "g", "s"], {
    scope: "group",
    value: 3,
    isForce: false,
  });
  assert.deepEqual(ids(fromGroup.writes), ["g", "s"]);
  assert.equal(fromGroup.left, 2);
  const fromSheet = planBulk(answered, ["h", "t", "g", "s"], {
    scope: "sheet",
    value: 3,
    isForce: false,
  });
  assert.deepEqual(ids(fromSheet.writes), ["s"]);
  assert.equal(fromSheet.left, 3);
});

test("confirmation writes over every finer mark and counts none as left", () => {
  const answered = marks([
    ["h", { value: 1, source: "hand" }],
    ["t", { value: 1, source: "topic" }],
  ]);
  const done = planBulk(answered, ["h", "t"], { scope: "sheet", value: 2, isForce: true });
  assert.deepEqual(done.writes, [
    { id: "h", from: { value: 1, source: "hand" }, to: { value: 2, source: "sheet" } },
    { id: "t", from: { value: 1, source: "topic" }, to: { value: 2, source: "sheet" } },
  ]);
  assert.equal(done.left, 0);
});

test("a skill that already shows the value is neither written nor counted", () => {
  const answered = marks([["a", { value: 2, source: "hand" }]]);
  const done = planBulk(answered, ["a"], { scope: "sheet", value: 2, isForce: false });
  assert.deepEqual(done.writes, []);
  assert.equal(done.left, 0);
});

test("a mass refusal marks rows without a value and skips what stands sharper", () => {
  const answered = marks([
    ["h", { value: 2, source: "hand" }],
    ["g", { value: 1, source: "group" }],
  ]);
  const done = planCannot(answered, ["h", "g", "b"], { scope: "topic", isForce: false });
  assert.equal(done.left, 1, "the hand answer stays, the group mark gives way");
  assert.deepEqual(done.writes, [
    {
      id: "g",
      from: { value: 1, source: "group" },
      to: { value: null, source: "topic", cannot: true },
    },
    { id: "b", from: null, to: { value: null, source: "topic", cannot: true } },
  ]);
});

test("a mass refusal over a mass refusal of its own rank only rewrites the reason", () => {
  const answered = marks([["g", { value: null, source: "topic", cannot: true }]]);
  const done = planCannot(answered, ["g"], { scope: "topic", isForce: false });
  assert.deepEqual(done.writes, [
    {
      id: "g",
      from: { value: null, source: "topic", cannot: true },
      to: { value: null, source: "topic", cannot: true },
    },
  ]);
  assert.equal(done.left, 0);
});

test("the cancel of a mass refusal brings back the value it wrote over", () => {
  const before = marks([["g", { value: 1, source: "group" }]]);
  const done = planCannot(before, ["g"], { scope: "sheet", isForce: true });
  const after = marks([["g", { value: null, source: "sheet", cannot: true }]]);
  assert.deepEqual(
    untouchedSince(after, done.writes).map(({ id, from }) => [id, from]),
    [["g", { value: 1, source: "group" }]],
  );
});

test("the cancel returns the marks it took and leaves what was changed since", () => {
  const answered = marks([["a", { value: 1, source: "hand" }]]);
  const done = planBulk(answered, ["a", "b"], { scope: "topic", value: 2, isForce: false });
  const after = marks([
    ["a", { value: 3, source: "hand" }],
    ["b", { value: 2, source: "topic" }],
  ]);
  assert.deepEqual(
    untouchedSince(after, done.writes).map(({ id, from }) => [id, from]),
    [["b", null]],
  );
});

test("the cancel of a replacement returns the finer mark it wrote over", () => {
  const before = marks([["a", { value: 1, source: "group" }]]);
  const done = planBulk(before, ["a"], { scope: "sheet", value: 2, isForce: true });
  const after = marks([["a", { value: 2, source: "sheet" }]]);
  assert.deepEqual(
    untouchedSince(after, done.writes).map(({ id, from }) => [id, from]),
    [["a", { value: 1, source: "group" }]],
  );
});

test("«Только пустые» keeps edits until the last blank in a topic is filled", () => {
  const empty = [item("a", "T", { cannotRate: false }), item("b", "T", { cannotRate: false })];
  const view = makeView({ onlyEmpty: true, onlyMain: false });
  assert.deepEqual(visibleIds(empty, view), ["a", "b"]);
  const filled = empty.map((row) => ({ ...row, value: 2 as const, cannotRate: false }));
  let held = view;

  for (const row of filled) {
    held = holdRow(held, row.id);
  }
  assert.deepEqual(visibleIds([...filled, item("c", "T")], held), ["a", "b", "c"]);
  assert.deepEqual(visibleIds(filled, held), []);
  assert.deepEqual(visibleIds(filled, view), []);
});

test("cancelling a fill under «Только пустые» shows the emptied skills again", () => {
  const filled = [
    item("a", "T", { value: 2, cannotRate: false }),
    item("b", "T", { value: 2, cannotRate: false }),
  ];
  const view = heldRows(makeView({ onlyEmpty: true, onlyMain: false }), filled);
  const cleared = filled.map((row) => ({ ...row, value: null }));
  assert.deepEqual(visibleIds(cleared, view), ["a", "b"]);
});

test("the filters hold the main skills and every topic that has a row", () => {
  const items = [
    item("a", "Код"),
    item("b", "Код", { value: 1, cannotRate: false }),
    item("c", "Тесты", { value: 3, main: true, cannotRate: false }),
  ];
  const sections = sectionsOf(items, makeView({ onlyEmpty: true, onlyMain: false }));
  assert.deepEqual(
    sections.map((section) => [section.name, section.rows.map((row) => row.id)]),
    [["Код", ["a"]]],
  );
  assert.deepEqual(
    sectionsOf(items, makeView({ onlyEmpty: false, onlyMain: true })).map((s) => s.name),
    ["Тесты"],
  );
});

test("a topic action counts only filtered unsent blanks and reports excluded blanks separately", () => {
  const items = [
    item("a", "T", { main: true }),
    item("b", "T"),
    item("c", "T", { sent: true }),
    item("d", "T", { value: 1 }),
    item("e", "U"),
  ];
  const scope = (isMainOnly: boolean) => {
    const topic = sectionsOf(items, makeView({ ...NO_FILTERS, onlyMain: isMainOnly })).find(
      (section) => section.name === "T",
    );
    assert.ok(topic);
    return bulkScopeOf(items, topic);
  };
  assert.deepEqual(scope(true), { empty: 1, hidden: 1 });
  assert.deepEqual(scope(false), { empty: 2, hidden: 0 });
});

test("a section counts every skill of its topic, not only the shown ones", () => {
  const items = [
    item("a", "Код"),
    item("b", "Код", { value: 1 }),
    item("c", "Тесты", { value: 3 }),
  ];
  const sections = sectionsOf(items, makeView(NO_FILTERS));
  assert.deepEqual(
    sections.map((section) => topicNote(section)),
    ["1 из 2", "1 из 1"],
  );
});

test("the main topic leads, topics outside the role follow and products close the sheet", () => {
  const items = [
    item("p", "Продукты", { isOptional: true }),
    item("w", "Работа с людьми", { isOptional: true }),
    item("x", "Тестирование", { isOptional: true }),
    item("t", "Тестирование"),
    item("n", "Node.js", { isPrimary: true }),
  ];
  const topics = topicSections(items, makeView(NO_FILTERS));
  assert.deepEqual(
    topics.map(({ name, total }) => [name, total]),
    [
      ["Node.js", 1],
      ["Тестирование", 1],
      ["Работа с людьми", 0],
      ["Продукты", 0],
    ],
  );
  // The skill of the role stands above the other one of the same topic.
  assert.deepEqual(ids(shownRows(topics)), ["n", "t", "x", "w", "p"]);
  assert.equal(topicNote({ name: "Продукты", done: 0, total: 0 }), "");
  assert.equal(roleProgress(items).left, 2);
  assert.equal(nextEmptyId(shownRows(topics), "t"), "n");
});

test("closing one head remembers it, and the all button answers for every head", () => {
  const closed: Closed = new Set();
  assert.equal(closed.has("tКод"), false);
  const one = toggleClosed(closed, "tКод");
  assert.equal(one.has("tКод"), true);
  assert.equal(toggleClosed(one, "tКод").has("tКод"), false);
  const keys = ["tJava", "tКод", "tТесты"];
  const all = toggleAllClosed(one, keys);
  assert.deepEqual(
    [...all].toSorted((a, b) => a.localeCompare(b)),
    [...keys].toSorted((a, b) => a.localeCompare(b)),
  );
  assert.equal(toggleAllClosed(all, keys).size, 0, "one press opens every head back");
});

test("rows before and after follow the flat order of the canvas", () => {
  const rows = [item("a", "Код"), item("b", "Тесты"), item("c", "Тесты")];
  assert.equal(rowAfter(rows, "a"), "b");
  assert.equal(rowBefore(rows, "b"), "a");
  assert.equal(rowAfter(rows, "c"), undefined);
  assert.equal(rowBefore(rows, "a"), undefined);
});

test("the last row of a topic leads into the next displayed topic", () => {
  const items = [
    item("a", "Тестирование", { isOptional: true }),
    item("b", "Код"),
    item("c", "Архитектура", { isPrimary: true }),
    item("d", "Код"),
  ];
  const rows = shownRows(topicSections(items, makeView(NO_FILTERS)));
  assert.deepEqual(ids(rows), ["c", "b", "d", "a"]);
  assert.equal(rowAfter(rows, "c"), "b");
  assert.equal(rowAfter(rows, "d"), "a");
  assert.equal(rowBefore(rows, "a"), "d");
  assert.equal(nextEmptyId(rows, "d"), "c");
  assert.equal(rowAfter(rows, "a"), undefined);
});

test("the next empty row looks below first and then from the start", () => {
  const rows = [
    item("a", "T", { value: 1 }),
    item("b", "T"),
    item("c", "T"),
    item("d", "T", { value: 1 }),
  ];
  assert.equal(nextEmptyId(rows, "a"), "b");
  assert.equal(nextEmptyId(rows, "c"), "b");
  assert.equal(nextEmptyId(rows, undefined), "b");
  assert.equal(nextEmptyId([item("a", "T", { value: 1 })], "a"), undefined);
});

test("only unsent rows without a mark are left to rate", () => {
  const items = [
    item("a", "T", { value: 1 }),
    item("b", "T", { sent: true }),
    item("c", "T", { sent: true, value: 1 }),
    item("d", "T"),
  ];
  assert.equal(roleProgress(items).left, 1);
});

test("the save area says that saving is automatic until the first change", () => {
  assert.equal(saveTextOf("saved", false), "Оценки сохраняются сами");
  assert.equal(saveTextOf("saving", false), "Сохраняем…");
  assert.equal(saveTextOf("saved", true), "Сохранено");
  assert.equal(saveTextOf("failed", true), "Не сохранилось, проверьте связь");
  assert.equal(saveTextOf("signedOut", false), SIGNED_OUT_TEXT);
  assert.equal(saveTextOf("refused", true), "Часть изменений не принята");
});

test("nothing is called saved while typed words wait", () => {
  assert.equal(shownSaveState("saved", true), "saving");
  assert.equal(shownSaveState("saved", false), "saved");
  assert.equal(shownSaveState("failed", true), "failed");
  assert.equal(shownSaveState("refused", true), "refused");
});

test("the word for skill follows the Russian plural rules", () => {
  assert.deepEqual(
    [1, 2, 5, 21].map((count) => skillWord(count)),
    ["навык", "навыка", "навыков", "навык"],
  );
});

test("the words for the main skills follow the Russian plural rules", () => {
  assert.deepEqual(
    [1, 2, 5, 31].map((count) => mainSkillWord(count)),
    ["главный навык", "главных навыка", "главных навыков", "главный навык"],
  );
});

test("giving back clears only what the take button filled and left untouched", () => {
  assert.deepEqual(revertIds(["a", "b", "c"], new Set(["b"])), ["a", "c"]);
  assert.deepEqual(revertIds(["a", "b"], new Set(["a", "b"])), []);
  assert.deepEqual(revertIds([], new Set(["a"])), []);
  assert.deepEqual(revertIds(["b"], new Set(["a", "c"])), ["b"]);
});

test("the line after taking counts the skills with the Russian word for the number", () => {
  assert.deepEqual(
    [1, 2, 5, 41].map((count) => filledLabel(count)),
    ["Заполнено 1 навык", "Заполнено 2 навыка", "Заполнено 5 навыков", "Заполнено 41 навык"],
  );
});

test("the current topic is the first on the strip, and at the page end the last visible one", () => {
  const names = ["T1", "T2", "T3"];
  assert.equal(pickActive(names, sight(["T2", "T3"])), "T2");
  assert.equal(pickActive(names, sight([])), "");
  assert.equal(pickActive(names, sight(["T2"], ["T2", "T3"], true)), "T3");
  assert.equal(pickActive(names, sight([], ["T3"], true)), "T3");
  assert.equal(pickActive(names, sight([], [], true)), "");
});

test("a topic gets an anchor id of its own name", () => {
  assert.equal(topicId("Параллелизм"), "topic-Параллелизм");
});

test("the screen prints the real share of the main skills of the role", () => {
  assert.equal(
    mainShareNote(73),
    `Они дают 73${NBSP}% баллов роли, остальные можно оценить потом.`,
  );
});

test("a short sending of the lead keeps the recall button in the bottom bar", () => {
  const partial = leadFootOf(
    [item("a", "T", { main: true, sent: true }), item("b", "T", { value: 2 }), item("c", "T")],
    true,
  );
  assert.equal(partial.isSent, false);
  assert.equal(partial.canRecall, true);
  assert.equal(partial.canSend, true);
  assert.deepEqual(partial.ready, ["b"]);
  assert.equal(leadFootOf([item("a", "T", { sent: true })], true).isSent, true);
  assert.equal(leadFootOf([item("a", "T", { sent: true })], false).canRecall, false);
  assert.equal(leadFootOf([item("a", "T", { main: true })], true).canSend, false);
});

test("the bar counts what a fill wrote and what it left alone", () => {
  assert.equal(setNote(12, 3, false), "Поставлено 12, не тронуто 3");
  assert.equal(setNote(12, 0, false), "Поставлено 12");
  assert.equal(setNote(12, 3, true), "Отказов: 12, не тронуто 3");
  assert.equal(setNote(12, 0, true), "Отказов: 12");
  assert.equal(undoneNote(7), "Отменено: 7");
});

test("the asking strip names the blanks and offers «Не знаю»", () => {
  assert.equal(askNote(5), `Без ответа 5. Поставить «Не${NBSP}знаю»?`);
  assert.equal(askNote(1), `Без ответа 1. Поставить «Не${NBSP}знаю»?`);
});

test("one sent row means the answer has been sent, the rest of the catalogue included", () => {
  const sent = item("s1", "T", { value: 2, sent: true });
  assert.equal(isAnswerSent([sent, item("s2", "T")]), true, "the form must not come back");
  assert.equal(isAnswerSent([item("s1", "T")]), false, "an answer without a sending stays a form");
  assert.equal(isAnswerSent([]), false);
});

test("the administrator has nothing to send until something of theirs waits", () => {
  const skills = [item("a", "T", { value: 2, main: true }), item("b", "T", { value: 1 })];
  const sheet = (unsent: readonly string[], sentAt: string | null): LeadSheet => ({
    reviewId: "r",
    personName: "",
    topicAbout: [],
    canRecall: false,
    sends: [],
    mainShare: 70,
    toCorrect: [],
    skills,
    administrator: { unsent, sentAt, lastSentAt: sentAt },
  });
  const untouched = leadBarOf(skills, sheet([], null));
  assert.deepEqual([untouched.canSend, untouched.isSent], [false, false]);
  const sent = leadBarOf(skills, sheet([], "2026-12-27"));
  assert.deepEqual([sent.canSend, sent.isSent], [false, true]);
  const saved = leadBarOf(skills, sheet(["b"], null));
  assert.deepEqual([saved.canSend, saved.ready], [true, ["b"]]);
  const typed = leadBarOf(
    skills.map((row) => (row.id === "a" ? { ...row, value: 0 } : row)),
    sheet([], "2026-12-27"),
  );
  assert.deepEqual([typed.canSend, typed.isSent, typed.ready], [true, false, ["a"]]);
});

test("a self change carries only the value and the example, a lead change also the refusal", () => {
  assert.deepEqual(toChange("a", { value: 2, cannotRate: true }, false), {
    skillId: "a",
    value: 2,
  });
  assert.deepEqual(toChange("a", { value: 2, cannotRate: true }, true), {
    skillId: "a",
    value: 2,
    cannotRate: true,
  });
});
