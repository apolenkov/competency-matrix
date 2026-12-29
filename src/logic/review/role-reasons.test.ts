import assert from "node:assert/strict";
import test from "node:test";

import { basisFor, pair, skill } from "./pairs.fixtures.ts";
import { roleReasons, type TopicReason } from "./role-reasons.ts";
import { evaluate } from "./score.ts";

const THIRDS = [
  pair("a1", 100, [1, 2]),
  pair("a2", 100, [1, null]),
  pair("b1", 500, [3, 2]),
  pair("b2", 200, [null, null]),
  pair("c1", 100, [0, 0]),
];

function brief(topics: readonly TopicReason[]) {
  return topics.map(({ topic, gained, possible }) => [topic, gained, possible]);
}

test("every skill tells its mark, what it gave and what it could give", () => {
  const topics = roleReasons(basisFor(THIRDS), THIRDS);
  assert.deepEqual(brief(topics), [
    ["b", 3333, 7000],
    ["a", 667, 2000],
    ["c", 0, 1000],
  ]);
  assert.deepEqual(
    topics[0]?.skills.map(({ id, mark, gained, possible }) => [id, mark, gained, possible]),
    [
      ["b1", 2, 3333, 5000],
      ["b2", null, 0, 2000],
    ],
  );
  assert.deepEqual(
    topics[1]?.skills.map(({ gained }) => gained),
    [334, 333],
    "the thirds are rounded so that the topic still adds up",
  );
});

test("the lower of the two marks counts, as in the points of the role", () => {
  const pairs = [pair("a", 600, [3, 2]), pair("b", 400, [1, 2])];
  const topics = roleReasons(basisFor(pairs), pairs);
  assert.deepEqual(brief(topics), [
    ["a", 4000, 6000],
    ["b", 1333, 4000],
  ]);
  assert.equal(evaluate(basisFor(pairs), pairs).points, 533.3);
});

test("a role without weights has nothing to explain", () => {
  const skills = [skill("a", [1000, 0])];
  const basis = { skills, thresholds: [0], role: 1 };
  assert.deepEqual(roleReasons(basis, [{ id: "a", self: 3, lead: 3 }]), []);
});
