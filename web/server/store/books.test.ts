// The two counts of a reference value: the told one speaks of people, the gate moves every holder.
import assert from "node:assert/strict";
import test from "node:test";

import { type Held, heldUses, seenUses } from "./books.ts";

function held(people: readonly string[], others: readonly string[]): Held {
  return { people, others };
}

test("the told count says people, not job titles, grades or skills", () => {
  assert.equal(seenUses("job", held(["a", "b"], []), "v"), 2);
  assert.equal(seenUses("grade", held(["a"], ["title-1", "title-2"]), "v"), 1);
  assert.equal(seenUses("level", held(["a", "b"], ["grade-1"]), "v"), 2);
  // A stage has no people at all: its words count the skills that stand on it.
  assert.equal(seenUses("stage", held([], ["skill-1", "skill-2", "skill-3"]), "v"), 3);
});

test("a level does not count its viewer, whatever holds it besides", () => {
  assert.equal(seenUses("level", held(["v"], ["grade-1", "grade-2"]), "v"), 0);
  assert.equal(seenUses("level", held(["v", "a"], []), "v"), 1);
});

test("a deletion counts every holder, and the gate keeps the old rule", () => {
  assert.equal(heldUses("job", held(["a", "b"], []), "v"), 2);
  assert.equal(heldUses("grade", held(["a"], ["title-1", "title-2"]), "v"), 3);
  assert.equal(heldUses("level", held(["a", "b"], ["grade-1"]), "v"), 3);
  assert.equal(heldUses("stage", held([], ["skill-1", "skill-2"]), "v"), 2);
  // The viewer's own level stays out of the gate too: nobody is moved for it.
  assert.equal(heldUses("level", held(["v"], []), "v"), 0);
  assert.equal(heldUses("level", held(["v"], ["grade-1"]), "v"), 1);
});
