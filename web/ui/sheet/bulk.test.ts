import assert from "node:assert/strict";
import test from "node:test";

import {
  changedAnswers,
  firstView,
  type Item,
  type Mark,
  planBulk,
  roleProgress,
  topicSections,
} from "./model.ts";
import { idsIn } from "./topic-groups.ts";

test("the warning counts changed answers including zero and refusals, skipping blanks and matches", () => {
  const answers = new Map<string, Mark>([
    ["zero", { value: 0, source: "hand" }],
    ["same", { value: 2, source: "topic" }],
    ["refusal", { value: null, source: "group", cannot: true }],
  ]);
  const fill = { scope: "sheet", value: 2, isForce: true } as const;
  const plan = planBulk(answers, ["zero", "same", "refusal", "empty"], fill);
  assert.equal(changedAnswers(plan), 2);
  assert.equal(plan.writes.length, 3);
  assert.equal(changedAnswers(planBulk(answers, ["empty", "same"], fill)), 0);
});

test("the same role counts cover mixed topics, sent answers and optional products", () => {
  const base: Item = {
    id: "a",
    name: "A",
    topic: "Library",
    about: "",
    value: 0,
    sent: true,
    note: "",
    main: false,
    cannotRate: false,
  };
  const items = [
    base,
    { ...base, id: "b", value: null, sent: false },
    { ...base, id: "c", isOptional: true },
    { ...base, id: "d", topic: "Продукты", isOptional: true, sent: false, value: null },
  ];
  assert.deepEqual(roleProgress(items), { total: 2, done: 1, sent: 1, left: 1 });
  const [library, products] = topicSections(items, firstView());
  assert.deepEqual([library?.name, library?.done, library?.total], ["Library", 1, 2]);
  assert.deepEqual(
    library?.rows.map((row) => row.id),
    ["a", "b", "c"],
  );
  assert.deepEqual([products?.name, products?.total], ["Продукты", 0]);
});

test("the whole sheet reaches the role alone, a topic reaches all its rows", () => {
  const row = {
    name: "A",
    about: "",
    value: null,
    sent: false,
    note: "",
    main: false,
    cannotRate: false,
  };
  const items = [
    { ...row, id: "a", topic: "Library" },
    { ...row, id: "b", topic: "Library", isOptional: true },
    { ...row, id: "c", topic: "Library", sent: true },
    { ...row, id: "d", topic: "Продукты", isOptional: true },
  ];
  assert.deepEqual(idsIn(items, "sheet", null), ["a"]);
  assert.deepEqual(idsIn(items, "topic", "Library"), ["a", "b"]);
  assert.deepEqual(idsIn(items, "topic", "Продукты"), ["d"]);
});
