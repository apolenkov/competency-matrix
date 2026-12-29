import assert from "node:assert/strict";
import test from "node:test";

import { ITEM } from "./item.fixtures.ts";
import { type Item, pruneDrafts } from "./model.ts";

test("only the draft fields that the fresh data shows are dropped", () => {
  const drafts = new Map([
    ["a", { value: 2 as const, cannotRate: false, note: "still typing " }],
    ["b", { value: 1 as const }],
  ]);
  const left = pruneDrafts(drafts, [ITEM, { ...ITEM, id: "b", value: 1 }]);
  assert.deepEqual([...left], [["a", { note: "still typing " }]]);
});

test("a confirmed clear drops the blank, but keeps a newer mark, reason or refusal", () => {
  const received = [{ ...ITEM, clearedToLead: true as const }];
  const left = (patch: Partial<Item>) =>
    pruneDrafts(new Map([[ITEM.id, patch]]), received).get(ITEM.id);
  assert.equal(left({ value: null }), undefined);
  assert.deepEqual(left({ value: null, note: "new" }), { note: "new" });
  assert.deepEqual(left({ value: 0 }), { value: 0 });
  assert.deepEqual(left({ value: null, cannotRate: true }), { value: null, cannotRate: true });
  const blank = new Map([[ITEM.id, { value: null }]]);
  assert.deepEqual(pruneDrafts(blank, [ITEM]), blank);
});
