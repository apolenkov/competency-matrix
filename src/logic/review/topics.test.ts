import assert from "node:assert/strict";
import test from "node:test";

import { discussionOf } from "./discussion.ts";
import { pair } from "./pairs.fixtures.ts";
import { strongTopics, weakTopics } from "./topics.ts";

test("a topic is strong when every skill of it has the highest mark on both sides", () => {
  const pairs = [
    pair("a1", 10, [3, 3]),
    pair("b1", 30, [3, 3]),
    pair("c1", 90, [3, 3]),
    pair("c2", 10, [3, 2]),
    pair("d1", 90, [3, null]),
  ];
  assert.deepEqual(strongTopics(pairs), ["b", "a"]);
});

test("the mean of a topic is weighted and takes the lower mark of a pair", () => {
  const [row] = weakTopics([[pair("a1", 30, [3, 1]), pair("a2", 10, [3, 3])]]);
  assert.deepEqual(row, { topic: "a", means: [1.5], mean: 1.5 });
});

test("a skill with one rating is not in the means", () => {
  const rows = weakTopics([
    [pair("a1", 30, [3, null]), pair("a2", 10, [2, 2]), pair("b1", 5, [1])],
  ]);
  assert.deepEqual(rows, [{ topic: "a", means: [2], mean: 2 }]);
});

test("the weakest topic goes first and a topic of two people is left out", () => {
  const both = [pair("a1", 10, [2, 2]), pair("b1", 10, [1, 1])];
  const rows = weakTopics([both, both, [pair("a1", 10, [2, 2]), pair("c1", 1, [0, 0])], both]);
  assert.deepEqual(rows, [
    { topic: "b", means: [1, 1, null, 1], mean: 1 },
    { topic: "a", means: [2, 2, 2, 2], mean: 2 },
  ]);
  assert.deepEqual(weakTopics([]), []);
});

test("a group has eight topics at most", () => {
  const pairs = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"].map((topic, index) =>
    pair(topic, 1, [index % 4, index % 4]),
  );
  assert.equal(weakTopics([pairs]).length, 8);
});

test("the talk splits the compared skills and puts the heaviest first", () => {
  const pairs = [
    pair("a", 10, [3, 2]),
    pair("b", 30, [2, 1]),
    pair("c", 20, [1, 2]),
    pair("d", 20, [2, 2]),
    pair("e", 90, [3, null]),
  ];
  const { pairCount, equalCount, selfAbove, leadAbove } = discussionOf(pairs);
  assert.deepEqual([pairCount, equalCount], [4, 1]);
  assert.deepEqual(
    selfAbove.map(({ id }) => id),
    ["b", "a"],
  );
  assert.deepEqual(
    leadAbove.map(({ id }) => id),
    ["c"],
  );
});
