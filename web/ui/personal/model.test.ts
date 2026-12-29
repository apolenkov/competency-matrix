import assert from "node:assert/strict";
import test from "node:test";

import {
  afterStep,
  BLANK,
  isFormAlone,
  NEEDED_MARKS,
  NEW_SKILL,
  NO_PLAN,
  placeOf,
  QUIET,
  refusalWords,
  tidied,
  withRole,
} from "./model.ts";

const RUST = { id: "rust", name: "Rust", about: "", value: 0 } as const;
const GO = { id: "go", name: "Go", about: "", value: null } as const;

test("a draft goes out without outer spaces and without foreign fields", () => {
  const typed = { ...RUST, name: "  Rust ", about: " для утилит  " };
  assert.deepEqual(tidied(typed), { name: "Rust", about: "для утилит", value: 0 });
  assert.deepEqual(tidied({ ...BLANK, name: " " }), BLANK);
});

test("one form is open at a time, and closing it keeps the removed skills", () => {
  let block = afterStep(QUIET, { kind: "removed", skill: RUST });
  block = afterStep(block, { kind: "open", form: "go" });
  block = afterStep(block, { kind: "open", form: "library" });
  assert.deepEqual(block, { form: "library", removed: [RUST] });
  assert.deepEqual(afterStep(block, { kind: "close" }), { form: null, removed: [RUST] });
});

test("a form without a row of its own stays open above the rows", () => {
  const isAlone = (form: string | null) => isFormAlone({ form, removed: [] }, [RUST]);
  assert.equal(isAlone(null), false);
  assert.equal(isAlone(NEW_SKILL), true);
  assert.equal(isAlone(RUST.id), false);
  assert.equal(isAlone(GO.id), true, "the skill is removed in another window");
});

test("only the refused change of a skill that has gone tells to save it anew", () => {
  const block = { form: GO.id, removed: [], sent: GO.id, refusal: "Такого навыка нет" };
  assert.match(refusalWords(block, [RUST]), /ещё раз, он запишется новым$/u);
  assert.equal(refusalWords(block, [RUST, GO]), "Такого навыка нет", "the row is still there");
  assert.equal(refusalWords({ ...block, refusal: "" }, [RUST]), "");
  const anew = { ...block, sent: NEW_SKILL, refusal: "У вас уже есть навык с таким названием" };
  assert.equal(refusalWords(anew, [RUST]), anew.refusal, "the second press is refused on its own");
});

test("a restored skill leaves the removed ones, the others stay", () => {
  const block = { form: null, removed: [RUST, GO] };
  assert.deepEqual(afterStep(block, { kind: "restored", id: "rust" }).removed, [GO]);
});

test("a role is taken and given back without touching the plan before", () => {
  const one = withRole(NO_PLAN, "lead", true);
  assert.deepEqual([...one.roleIds], ["lead"]);
  assert.deepEqual([...withRole(one, "lead", false).roleIds], []);
  assert.equal(NO_PLAN.roleIds.size, 0);
});

test("a plan names what it lacks, then turns into a place in the catalogue", () => {
  const roleIds = new Set(["lead"]);
  assert.equal(placeOf(NO_PLAN), "Выберите тему и роль");
  assert.equal(placeOf({ topicId: "code", roleIds: new Set(), need: 2 }), "Выберите тему и роль");
  assert.equal(placeOf({ topicId: "", roleIds, need: 2 }), "Выберите тему и роль");
  assert.equal(placeOf({ topicId: "code", roleIds, need: null }), "Выберите нужную оценку");
  const place = { topicId: "code", roleIds: ["lead"], need: 2 };
  assert.deepEqual(placeOf({ topicId: "code", roleIds, need: 2 }), place);
});

test("zero is not among the needed marks", () => {
  assert.deepEqual(NEEDED_MARKS, [1, 2, 3]);
});
