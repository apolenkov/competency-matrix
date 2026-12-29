import assert from "node:assert/strict";
import test from "node:test";

import {
  issuedWord,
  levelLine,
  missingPointsNote,
  peopleStep,
  pointsPromise,
  readPageParameter,
  summedUpLine,
} from "./model.ts";

test("a cell without points says in short words why there are none", () => {
  assert.equal(missingPointsNote({ stage: null, pendingReason: "черновик" }), "оценка скрыта");
  for (const stage of ["filling", "waiting"] as const) {
    assert.equal(missingPointsNote({ stage, pendingReason: "в работе" }), "в работе");
  }
  assert.equal(missingPointsNote({ stage: "talking" }), "ждёт разговора");
  assert.equal(missingPointsNote({ stage: "issued" }), "итог выдан");
  assert.equal(missingPointsNote({ stage: "reconsidering" }), "идёт пересмотр");
});

test("no dot stands before the note when the points carry no level", () => {
  assert.equal(levelLine("", true), "предварительно");
  assert.equal(levelLine("Middle", true), "Middle · предварительно");
  assert.equal(levelLine("Middle", false), "Middle");
});

test("a screen without points still says that the result is issued", () => {
  assert.equal(issuedWord("issued"), "Итог выдан");
  assert.equal(issuedWord("reconsidering"), "Идёт пересмотр");
  assert.equal(issuedWord("talking"), null);
  assert.equal(issuedWord(null), null);
});

test("the journal page reads from the address or falls back to the first one", () => {
  assert.equal(readPageParameter(undefined), 1);
  assert.equal(readPageParameter(""), 1);
  assert.equal(readPageParameter("2"), 2);
  assert.equal(readPageParameter(["3", "4"]), 3);
  assert.equal(readPageParameter("0"), 1);
  assert.equal(readPageParameter("-4"), 1);
  assert.equal(readPageParameter("1.5"), 1);
  assert.equal(readPageParameter("book"), 1);
});

test("the empty place of people names its one next step", () => {
  assert.deepEqual(peopleStep(null), { label: "Начать новую оценку", href: "/admin" });
  assert.deepEqual(peopleStep({ id: "p", title: "" }), {
    label: "Добавить людей в команды",
    href: "/admin/teams",
  });
});

test("the line over the analysis names the day only when the results are summed up", () => {
  assert.equal(summedUpLine(null), undefined);
  assert.equal(summedUpLine("28 декабря"), "Итоги подведены 28 декабря");
});

test("the points are promised only while the assessment is open", () => {
  assert.equal(pointsPromise(false), " Балл появится, когда готовы обе оценки.");
  assert.equal(pointsPromise(true), "");
});
