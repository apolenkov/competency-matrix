import assert from "node:assert/strict";
import test from "node:test";

import { isRoleSent, type Item, leadFootOf } from "./model.ts";

function row(id: string, part: Partial<Item>): Item {
  const base = { id, name: id, block: "T", topic: "T", about: "", note: "", value: null };
  return { ...base, sent: false, cannotRate: false, main: false, isOptional: false, ...part };
}

const GONE = row("a", { sent: true, value: 2 });
const OPEN = row("b", { isOptional: true });

test("the open rows outside the role do not hold a sent sheet back", () => {
  assert.equal(isRoleSent([GONE, OPEN]), true);
  assert.equal(leadFootOf([GONE, OPEN], true).isSent, true);
});

test("an answered row outside the role still waits for the sending", () => {
  const foot = leadFootOf([GONE, { ...OPEN, value: 1 }], true);
  assert.deepEqual([foot.isSent, foot.ready], [false, ["b"]]);
});

test("a sheet without skills of the role is never sent", () => {
  assert.equal(isRoleSent([]), false);
  assert.equal(isRoleSent([OPEN]), false);
  assert.equal(isRoleSent([row("c", {}), GONE]), false);
});
