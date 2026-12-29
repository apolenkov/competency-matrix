import assert from "node:assert/strict";
import test from "node:test";

import { growthOf, leadAboveGain } from "./growth.ts";
import { basisFor, pair } from "./pairs.fixtures.ts";
import { evaluate, type SkillPair } from "./score.ts";

const growth = (pairs: readonly SkillPair[]): ReturnType<typeof growthOf> =>
  growthOf(basisFor(pairs), pairs);

test("the heaviest weak skills go first and the steps stop at the next level", () => {
  const pairs = [
    pair("a", 100, [2, 2]),
    pair("b", 300, [2, 2]),
    pair("c", 300, [1, 1]),
    pair("d", 300, [3, 3]),
  ];
  const { nextLevel, missing, steps, reached } = growth(pairs);
  assert.equal(nextLevel, "Senior");
  assert.equal(missing, 33.3);
  assert.deepEqual(
    steps.map(({ skillId, from, to, points }) => [skillId, from, to, points]),
    [["c", 1, 2, 100]],
  );
  assert.equal(reached, 766.7);
});

test("a skill the tech lead rated higher asks for a corrected self-rating, not for growth", () => {
  const { steps } = growth([pair("a", 600, [1, 2]), pair("b", 400, [2, 2])]);
  assert.deepEqual(
    steps.map(({ skillId }) => skillId),
    ["b"],
  );
});

test("a skill without the tech lead grows from the self-rating", () => {
  const { steps, reached } = growth([pair("a", 1000, [1, null])]);
  assert.deepEqual([steps[0]?.from, steps[0]?.to, reached], [1, 2, 666.7]);
});

test("the list has twelve steps at most and tells the score they give", () => {
  const zeros = Array.from({ length: 39 }, (_, index) => pair(`a${index}`, 25, [0, 0]));
  const { steps, reached, missing } = growth([...zeros, pair("b", 25, [3, 3])]);
  assert.equal(steps.length, 12);
  assert.equal(reached, 125);
  assert.equal(missing, 375);
});

test("with no points at all the lowest level comes first", () => {
  const { nextLevel, missing, steps } = growth([pair("a", 100, [0, 0]), pair("b", 900, [0, 0])]);
  assert.deepEqual([nextLevel, missing, steps.length], ["Junior", 300, 1]);
});

test("nobody grows above the highest level", () => {
  assert.deepEqual(growth([pair("a", 900, [3, 3]), pair("b", 100, [1, 1])]), {
    nextLevel: null,
    missing: 0,
    steps: [],
    reached: 933.3,
  });
});

test("the points of a step are those of evaluateRole for the step alone", () => {
  const pairs = [pair("a", 25, [1, 1]), pair("b", 375, [3, 3]), pair("c", 600, [0, 1])];
  const { steps } = growth(pairs);
  const alone = evaluate(basisFor(pairs), [{ id: "a", self: 1, lead: 1 }]);
  assert.equal(alone.points, 8.3);
  assert.deepEqual(
    steps.map(({ points }) => points),
    [alone.points],
  );
});

test("agreeing with a higher rating of the tech lead adds its points", () => {
  const pairs = [pair("a", 300, [1, 3]), pair("b", 300, [2, 1]), pair("c", 400, [2, null])];
  assert.deepEqual(leadAboveGain(basisFor(pairs), pairs), { count: 1, points: 200 });
});
