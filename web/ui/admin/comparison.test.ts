import assert from "node:assert/strict";
import test from "node:test";

import type { PairedSkill, SkillRequest } from "../../contract/result.ts";
import {
  differenceText,
  diffWords,
  employeeRequests,
  hasOpenAdminRequest,
  NOTHING_TO_COMPARE,
  pairLine,
  pairStats,
  requestStateText,
  skillRequest,
  skillTopics,
  topicGroups,
} from "./model.ts";

function pair(over: Partial<PairedSkill> = {}): PairedSkill {
  return {
    id: "s1",
    name: "Навык",
    topic: "Тема",
    self: 2,
    selfNote: "",
    lead: 1,
    leadNote: "",
    ...over,
  };
}

function line(...skills: PairedSkill[]): string {
  return pairLine(pairStats(skills));
}

test("the words beside the score count the skills apart, and are silent with one rating", () => {
  const same = pair({ lead: 2 });
  assert.equal(line(pair(), pair({ lead: 3 }), same), "Разошлись 2 из 3");
  assert.equal(line(pair(), same), "Разошлась 1 из 2");
  assert.equal(line(same, pair({ self: null })), "Оценки совпали");
  assert.equal(line(pair({ lead: null })), "");
});

function request(over: Partial<SkillRequest> = {}): SkillRequest {
  return {
    id: "q1",
    skillId: "s1",
    name: "Навык",
    example: "",
    state: "asked",
    reply: "",
    byAdmin: false,
    ...over,
  };
}

test("comparison counts differences and hides equal skills", () => {
  const skills = [
    pair({ id: "a", self: 2, lead: 2 }),
    pair({ id: "b", self: 3, lead: 1 }),
    pair({ id: "c", self: 1, lead: 2 }),
    pair({ id: "d", self: null, lead: 1 }),
  ];
  assert.deepEqual(pairStats(skills), { compared: 3, equal: 1, selfAbove: 1, leadAbove: 1 });
  assert.equal(differenceText(skills[0] ?? pair()), "совпало");
  assert.equal(differenceText(skills[1] ?? pair()), "+2 · себе выше");
  assert.equal(differenceText(skills[2] ?? pair()), "−1 · лид выше");
  assert.equal(differenceText(skills[3] ?? pair()), "—");
  // A lead who could not rate has answered all the same: there is only no number to set against.
  assert.equal(pairStats([pair({ self: 1, lead: null })]).compared, 0);
  assert.doesNotMatch(NOTHING_TO_COMPARE, /не отправил|не заполнил/u);
  assert.deepEqual(
    skillTopics(skills, true).flatMap(({ skills: rows }) => rows.map(({ id }) => id)),
    ["b", "c"],
  );
  assert.equal(skillTopics(skills, false).length, 1);
});

test("the differences gather under their topics in the chosen direction", () => {
  const skills = [
    pair({ id: "a", topic: "Код", self: 3, lead: 2 }),
    pair({ id: "b", topic: "Код", self: 2, lead: 2 }),
    pair({ id: "c", topic: "Люди", self: 1, lead: 2 }),
    pair({ id: "d", topic: "Код", self: null, lead: 2 }),
  ];
  const shape = (filter: "diff" | "self" | "lead" | "all") =>
    topicGroups(skills, filter).map(({ topic, skills: rows }) => [topic, rows.map(({ id }) => id)]);
  assert.deepEqual(shape("diff"), [
    ["Код", ["a"]],
    ["Люди", ["c"]],
  ]);
  assert.deepEqual(shape("self"), [["Код", ["a"]]]);
  assert.deepEqual(shape("lead"), [["Люди", ["c"]]]);
  // A match and a skill without one of the marks can be asked about too.
  assert.deepEqual(shape("all"), [
    ["Код", ["a", "b", "d"]],
    ["Люди", ["c"]],
  ]);
});

test("the difference reads in words on both sides", () => {
  assert.equal(diffWords(pair({ self: 2, lead: 2 })), "совпало");
  assert.equal(diffWords(pair({ self: 3, lead: 2 })), "себе выше на 1");
  assert.equal(diffWords(pair({ self: 1, lead: 2 })), "лид выше на 1");
  assert.equal(diffWords(pair({ self: 1.5, lead: 2 })), "лид выше на 0,5");
  assert.equal(diffWords(pair({ self: null, lead: 2 })), "—");
  assert.equal(diffWords(pair({ self: 2, lead: null })), "—");
});

test("requests are told apart by author and state", () => {
  const admin = request({ id: "q1", byAdmin: true, state: "accepted" });
  const asked = request({ id: "q2", state: "asked" });
  const settled = request({ id: "q3", skillId: "s2", state: "settled" });
  const all = [admin, asked, settled];
  assert.equal(hasOpenAdminRequest(all, "s1"), true);
  assert.equal(hasOpenAdminRequest(all, "s2"), false);
  assert.deepEqual(
    employeeRequests(all).map(({ id }) => id),
    ["q2", "q3"],
  );
  assert.equal(skillRequest(all, "s1")?.id, "q2");
  assert.equal(skillRequest(all, "s2"), undefined);
  assert.equal(requestStateText("accepted", false), "Принята, нужен новый итог");
  assert.equal(requestStateText("accepted", true), "Принята");
  assert.equal(requestStateText("asked", true), "Без ответа");
});
