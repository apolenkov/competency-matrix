import assert from "node:assert/strict";
import test from "node:test";

import { historyPosition, holdTrip } from "./card-history.ts";

test("a refresh replacing the card entry still asks on back", () => {
  const live = { key: "card", index: 2 };
  const card = historyPosition(live);
  assert.ok(card);
  // replaceState replaces the object but keeps its slot in the history.
  const replacement = { ...live };
  live.index = -1;
  const asked: number[] = [];
  const step = holdTrip(
    (steps) => {
      asked.push(steps);
    },
    () => {
      assert.equal(card.key, replacement.key);
    },
  );
  step(1 - card.index);
  step(replacement.index - card.index);
  assert.deepEqual(asked, [-1]);
});

test("a double back cannot turn into forward while the card comes back", () => {
  const questions: number[] = [];
  const moves: number[] = [];
  const step = holdTrip(
    (target) => {
      questions.push(target);
    },
    (move) => {
      moves.push(move);
    },
  );
  // The second back arrives before the first return. A queued return can pass the card.
  for (const away of [-1, -2, -1, 1]) step(away);
  assert.deepEqual(questions, []);
  step(0);
  assert.deepEqual(questions, [-1]);
  assert.deepEqual(moves, [1, 2, 1, -1]);
  // A new press after staying has its own destination.
  step(1);
  step(0);
  assert.deepEqual(questions, [-1, 1]);
});

test("a single jump over several entries keeps its distance", () => {
  const questions: number[] = [];
  const step = holdTrip(
    (target) => {
      questions.push(target);
    },
    (move) => {
      assert.equal(move, 2);
    },
  );
  step(-2);
  step(0);
  assert.deepEqual(questions, [-2]);
});
