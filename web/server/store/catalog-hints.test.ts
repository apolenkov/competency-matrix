import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { inlineTopics } from "../../../src/io/inline-hints.ts";

interface SkillRow {
  readonly id: string;
  readonly block: string;
}

const SKILLS_FOLDER = new URL("../../../data/skills/", import.meta.url);
const HINTS_FOLDER = new URL("../../../data/skill-hints/", import.meta.url);
const TOPICS_FILE = "topics.json";

function readTexts(file: URL): Record<string, string> {
  return JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
}

function readSkills(file: URL): readonly SkillRow[] {
  return JSON.parse(readFileSync(file, "utf8")) as readonly SkillRow[];
}

function filesIn(folder: URL, skip: readonly string[] = []): URL[] {
  const own = readdirSync(folder).filter((name) => !skip.includes(name));
  return own.map((name) => new URL(name, folder));
}

function allSkills(): SkillRow[] {
  return filesIn(SKILLS_FOLDER).flatMap((file) => readSkills(file));
}

/**
Every pair of the files, so an id written twice is seen.
*/
function hints(): [string, string][] {
  const parts = filesIn(HINTS_FOLDER, [TOPICS_FILE]).map((file) => readTexts(file));
  return parts.flatMap((part) => Object.entries(part));
}

function byText(a: string, b: string): number {
  return Number(a > b) - Number(a < b);
}

const SKILLS = allSkills();

test("the hint files cover every skill id of the catalogue and add none of their own", () => {
  assert.ok(SKILLS.length > 0);
  const hinted = hints().map(([id]) => id);
  assert.deepEqual(hinted.toSorted(byText), SKILLS.map((skill) => skill.id).toSorted(byText));
});

test("every hint of a skill has words", () => {
  const silent = hints().filter(([, words]) => words.trim() === "");
  assert.deepEqual(silent, []);
});

test("every topic block of the catalogue has a non-empty description", () => {
  const blocks = [...new Set(SKILLS.map((skill) => skill.block))];
  const topics = { ...readTexts(new URL(TOPICS_FILE, HINTS_FOLDER)), ...inlineTopics };
  assert.deepEqual(new Set(blocks), new Set(Object.keys(topics)));
  const silent = blocks.filter((block) => (topics[block] ?? "").trim() === "");
  assert.deepEqual(silent, []);
});

test("every catalogue skill has a distinct id", () => {
  assert.equal(new Set(SKILLS.map(({ id }) => id)).size, SKILLS.length);
});

test("the sample starts with the library topic", () => {
  assert.deepEqual(Object.keys(inlineTopics), ["Library"]);
});
