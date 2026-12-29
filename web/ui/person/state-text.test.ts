import assert from "node:assert/strict";
import test from "node:test";

import { stateWord } from "../admin/team-model.ts";
import { roleNote, stateText } from "./state-text.ts";

test("the choice of a role says from when it acts", () => {
  assert.match(roleNote({ reviewId: "r" }, false), /^Действует со следующей оценки/u);
  assert.match(roleNote({ reviewId: null }, false), /роль действует сразу/u);
});

test("the own card tells nothing of the own check", () => {
  assert.equal(roleNote({ reviewId: null }, true), roleNote({ reviewId: "r" }, true));
});

test("a draft is told with its count, and only an empty sheet is not started", () => {
  const draft = { done: 40, total: 84 };
  assert.equal(stateText({ state: "none", draft }, false), "черновик: 40 из 84");
  assert.equal(stateText({ state: "hidden", draft: null }, false), "оценка скрыта");
  for (const state of ["none", "sent", "rated"] as const) {
    assert.equal(stateText({ state, draft: null }, false), stateWord(state, false));
  }
});
