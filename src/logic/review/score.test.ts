import assert from "node:assert/strict";
import test from "node:test";

import { basisFor, pair, skill } from "./pairs.fixtures.ts";
import { evaluate, scoreOf } from "./score.ts";

const FULL = [pair("a", 600, [3, 2]), pair("b", 400, [1, 2])];

test("the score is the one of evaluateRole and nothing of the two sides comes with it", () => {
  const { points } = evaluate(basisFor(FULL), FULL);
  const score = scoreOf(basisFor(FULL), FULL);
  assert.deepEqual(score, { points, level: "Middle", isPreliminary: false });
  assert.equal(points, 533.3);
});

test("a skill without the tech lead makes the score preliminary", () => {
  const pairs = [pair("a", 600, [3, 2]), pair("b", 400, [1, null])];
  assert.deepEqual(scoreOf(basisFor(pairs), pairs), {
    points: 533.3,
    level: "Middle",
    isPreliminary: true,
  });
});

test("there is no level while something is not rated or nothing is known", () => {
  const partial = [pair("a", 600, [3, 2]), pair("b", 400, [null, null])];
  assert.equal(scoreOf(basisFor(partial), partial).level, null);
  const empty = [pair("a", 1000, [0, 0])];
  assert.deepEqual(scoreOf(basisFor(empty), empty), {
    points: 0,
    level: null,
    isPreliminary: false,
  });
});

test("a role added by the administrator is counted, an empty or an unknown one is refused", () => {
  const skills = [skill("a", [600, 500, 0]), skill("b", [400, 500, 0])];
  const marks = [
    { id: "a", self: 3, lead: 3 },
    { id: "b", self: 0, lead: null },
  ];
  const basis = { skills, thresholds: [0, 0.4, 0.7, 0.85] };
  const added = 1;
  assert.equal(scoreOf({ ...basis, role: added }, marks).points, 500);
  assert.throws(() => scoreOf({ ...basis, role: added + 1 }, marks), /Роль без весов/u);
  assert.throws(() => scoreOf({ ...basis, role: added + 2 }, marks), /Неизвестная роль/u);
});
