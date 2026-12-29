import assert from "node:assert/strict";
import test from "node:test";

import type { SkillReason, TopicReason } from "../../../src/logic/review/role-reasons.ts";
import { RATING_WORDS } from "../rating-words.ts";
import {
  gainedText,
  levelNote,
  levelWord,
  markWord,
  missingText,
  mostGained,
  mostMissing,
  percentText,
  rolesInOrder,
  shareText,
  topicBar,
  topicText,
} from "./role-reasons-model.ts";

function skill(name: string, gained: number, possible: number): SkillReason {
  return { id: name, name, mark: 1, gained, possible };
}

function topic(name: string, skills: readonly SkillReason[]): TopicReason {
  return {
    topic: name,
    gained: skills.reduce((total, { gained }) => total + gained, 0),
    possible: skills.reduce((total, { possible }) => total + possible, 0),
    skills,
  };
}

const NBSP = "\u{A0}";
const NOTHING_GIVEN = [topic("Книги", [skill("Library", 0, 60)])];
const ALL_GIVEN = [topic("Книги", [skill("Library", 60, 60)])];
const TOPICS = [
  topic("Книги", [skill("Library", 400, 600), skill("Index", 0, 200)]),
  topic("Данные", [skill("Desk", 300, 300), skill("Shelf", 50, 100)]),
];

test("every share has two decimals, and nothing at all is a bare zero", () => {
  assert.equal(percentText({ percentage: 50.67 }), `50,67${NBSP}%`);
  assert.equal(percentText({ percentage: 69.97 }), `69,97${NBSP}%`);
  assert.equal(shareText(7460), `74,60${NBSP}%`);
  assert.equal(shareText(0), `0${NBSP}%`);
  assert.equal(topicText({ gained: 2021, possible: 2220 }), `20,21 из 22,20${NBSP}%`);
  assert.equal(topicText({ gained: 0, possible: 90 }), `0 из 0,90${NBSP}%`);
  assert.equal(gainedText({ gained: 400 }), `+4,00${NBSP}%`);
  assert.equal(gainedText({ gained: 0 }), `0${NBSP}%`);
  assert.equal(missingText({ gained: 401, possible: 600 }), `не хватает 1,99${NBSP}%`);
  assert.equal(missingText({ gained: 30, possible: 30 }), "");
});

test("a mark is told in words, and no answer is not a zero", () => {
  assert.deepEqual(
    [0, 1, 2, 3, null, 2.5].map((mark) => markWord(mark, RATING_WORDS)),
    ["не знаю", "с помощью", "без помощи", "сложные задачи", "нет ответа", "оценка 2,5"],
  );
});

test("the two lines on top name three skills at most, over all topics", () => {
  const words = (rows: ReturnType<typeof mostGained>) =>
    rows.map(({ name, share }) => `${name} ${share}`);
  assert.deepEqual(words(mostGained(TOPICS)), [
    `Library 4,00${NBSP}%`,
    `Desk 3,00${NBSP}%`,
    `Shelf 0,50${NBSP}%`,
  ]);
  assert.deepEqual(words(mostMissing(TOPICS)), [
    `Library 2,00${NBSP}%`,
    `Index 2,00${NBSP}%`,
    `Shelf 0,50${NBSP}%`,
  ]);
  assert.deepEqual(mostGained(NOTHING_GIVEN), []);
  assert.deepEqual(mostMissing(ALL_GIVEN), []);
});

test("a role without a single answer has no percent and stands last, after a rated zero", () => {
  const roles = [
    { roleName: "silent", percentage: null },
    { roleName: "zero", percentage: 0 },
    { roleName: "weightless", percentage: null },
    { roleName: "strong", percentage: 7.5 },
    { roleName: "own", percentage: 7.5 },
  ];
  assert.deepEqual(
    roles.map((role) => percentText(role)),
    ["", `0${NBSP}%`, "", `7,50${NBSP}%`, `7,50${NBSP}%`],
  );
  assert.deepEqual(
    rolesInOrder(roles, "own").map(({ roleName }) => roleName),
    ["own", "strong", "zero", "silent", "weightless"],
  );
});

test("the line of a role names the level, or the reason the server gives for its absence", () => {
  const reason = "Нет знаний по роли";
  const none = { level: null, levelReason: reason };
  const zeros = { ...none, percentage: 0, meetsMinimum: false };
  assert.deepEqual([levelWord(zeros), levelNote(zeros)], [reason, "ниже минимума"]);
  const partial = { ...none, percentage: 33.3, meetsMinimum: null };
  assert.deepEqual([levelWord(partial), levelNote(partial)], ["не всё оценено", ""]);
  const silent = { ...none, percentage: null, meetsMinimum: null };
  assert.deepEqual([levelWord(silent), levelNote(silent)], ["не оценено", ""]);
  // The role of the period keeps its level while the answers are incomplete, and says so beside.
  const early = { level: "Junior", levelReason: null, percentage: 33.3, meetsMinimum: null };
  assert.deepEqual([levelWord(early), levelNote(early)], ["Junior", "не всё оценено"]);
  const whole = { ...early, percentage: 70, meetsMinimum: true };
  assert.deepEqual([levelWord(whole), levelNote(whole)], ["Junior", ""]);
});

test("the track of a topic is as long as its weight and filled by what it gave", () => {
  assert.deepEqual(
    TOPICS.map((row) => topicBar(row, TOPICS)),
    [
      { track: 100, fill: 50 },
      { track: 50, fill: 87.5 },
    ],
  );
});
