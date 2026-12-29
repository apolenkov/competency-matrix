import assert from "node:assert/strict";
import test from "node:test";

import { type FilledSkill, type ReviewFacts, stageOf } from "./stage.ts";

const SKILLS = ["a", "b", "c"];
const sent = (side: FilledSkill["side"], skillIds: readonly string[]): FilledSkill[] =>
  skillIds.map((skillId) => ({ skillId, side, isSent: true, cannotRate: false, authorId: side }));
const facts = (rest: Partial<ReviewFacts>): ReviewFacts => ({
  skillIds: SKILLS,
  mainSkillIds: ["a"],
  isTalkOpen: false,
  filled: [],
  isIssued: false,
  hasAcceptedRequest: false,
  ...rest,
});
const stageWith = (filled: readonly FilledSkill[]): string => stageOf(facts({ filled }));

test("the stage follows from what is sent", () => {
  assert.equal(stageOf(facts({})), "filling");
  assert.equal(stageWith(sent("SELF", ["a", "b"])), "filling");
  assert.equal(stageWith(sent("LEAD", SKILLS)), "filling");
  assert.equal(stageWith(sent("SELF", SKILLS)), "waiting");
  const both = [...sent("SELF", SKILLS), ...sent("LEAD", ["a"])];
  assert.equal(stageOf(facts({ filled: both })), "talking");
  assert.equal(stageOf(facts({ filled: both, isIssued: true })), "issued");
  assert.equal(
    stageOf(facts({ filled: both, isIssued: true, hasAcceptedRequest: true })),
    "reconsidering",
  );
});

test("the answers of the administrator stand in place of the missing ones of the tech lead", () => {
  const self = sent("SELF", SKILLS);
  const lead = sent("LEAD", ["a"]);
  const mainSkillIds = ["a", "b"];
  const by = (filled: readonly FilledSkill[], admin: readonly string[]): string =>
    stageOf(facts({ mainSkillIds, filled, adminSent: new Set(admin) }));
  assert.equal(by(self, ["a", "b"]), "talking");
  assert.equal(by([...self, ...lead], ["b"]), "talking");
  assert.equal(by([...self, ...lead], ["c"]), "waiting");
  assert.equal(by([], ["a", "b"]), "filling");
});
