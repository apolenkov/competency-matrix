import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { required } from "../../src/logic/required.ts";
import { ratingsView } from "../server/admin/ratings-view.ts";
import { callerOf } from "../server/api/caller.fixtures.ts";
import { peopleList } from "../server/people-list/people-list.ts";
import {
  ADMIN,
  FILLING,
  LEAD,
  person,
  reviewOf,
  training,
} from "../server/review/blind.fixtures.ts";
import { leadSheet, selfSheet } from "../server/review/sheets.ts";
import {
  firstView,
  type Item,
  makeView,
  marksOf,
  nextEmptyId,
  planBulk,
  roleProgress,
  sectionsOf,
  shownRows,
  topicSections,
  untouchedSince,
} from "../ui/sheet/model.ts";
import { idsIn } from "../ui/sheet/topic-groups.ts";

async function setup(t: TestContext) {
  const client = await training(t);
  const reviewId = await reviewOf(client, FILLING);
  const { skills } = await leadSheet(client, LEAD, reviewId);
  return { client, reviewId, skills };
}

test("both Library sheets partition the catalogue without losing answers or duplicating anchors", async (t) => {
  const { client, skills } = await setup(t);
  const own = required(await selfSheet(client, person(FILLING)));
  const self = own.skills.map((row) => ({ ...row, main: false, cannotRate: false }));
  for (const items of [self, skills]) {
    const topics = topicSections(items, firstView());
    const rows = shownRows(topics);
    assert.equal(items.length, 5);
    assert.equal(rows.length, items.length);
    assert.deepEqual(new Set(rows), new Set(items));
    assert.equal(new Set(topics.map(({ name }) => name)).size, topics.length);
    assert.equal(topics[0]?.rows[0]?.name, "Find a book on the shelf");
    assert.equal(topics.at(-1)?.name, "Продукты");
    // The skills of the role stand first in their topic, the others follow them there.
    const library = required(topics.find(({ name }) => name === "Library"));
    const needs = library.rows.map((row) => row.isOptional === true);
    assert.deepEqual([library.total, needs.indexOf(true), needs.length], [3, -1, 3]);
    assert.deepEqual(
      idsIn(rows, "topic", "Library"),
      library.rows.map((row) => row.id),
    );
  }
});

test("a whole sheet fill targets only the role and undo restores all marks", async (t) => {
  const { skills } = await setup(t);
  const items = skills.map((row) => ({ ...row, value: row.isOptional ? (1 as const) : null }));
  const ids = idsIn(items, "sheet", null);
  assert.equal(ids.length, 3);
  const before = marksOf(items, new Map());
  const { writes } = planBulk(before, ids, { scope: "sheet", value: 2, isForce: true });
  assert.equal(writes.length, 3);
  const after = new Map(before);
  for (const { id, to } of writes) after.set(id, required(to));
  assert.equal(after.size, 5);
  for (const { id, from } of untouchedSince(after, writes)) {
    if (from === null) after.delete(id);
    else after.set(id, from);
  }
  assert.deepEqual(after, before);
});

test("a completed Library topic has no empty target even with blank extra Library rows", async (t) => {
  const { skills } = await setup(t);
  const items: Item[] = skills.map((row) => ({
    ...row,
    topic: row.id === "demo-03" ? "Archive" : "Library",
    value: row.isOptional || row.id === "demo-03" ? null : 0,
  }));
  const empty = makeView({ onlyEmpty: true, onlyMain: false });
  const topics = sectionsOf(items, empty);
  assert.ok(topics.every((topic) => topic.name !== "Library"));
  const rows = shownRows(topicSections(items, empty));
  assert.equal(rows.length, 1);
  assert.equal(roleProgress(items).left, rows.length);
  assert.ok(rows.every((row) => !row.isOptional));
  const full = topicSections(items, firstView());
  assert.equal(nextEmptyId(shownRows(full), undefined), rows[0]?.id);
  assert.equal(idsIn(rows, "sheet", null).length, 1);
  assert.equal(idsIn(items, "topic", "Library").length, 4);
});

async function sendLibrary(t: TestContext) {
  const { client, reviewId, skills } = await setup(t);
  const employee = person(FILLING);
  const self = callerOf(client, employee);
  const skillId = required(skills.find((row) => row.isOptional && row.topic === "Продукты")).id;
  await self.saveOwn({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
    ratings: skills
      .filter((row) => !row.isOptional || row.id === skillId)
      .map(({ id }) => ({ skillId: id, value: 1 })),
  });
  const own = required(await selfSheet(client, employee));
  assert.deepEqual(own.sends, []);
  assert.equal(roleProgress(own.skills).sent, 3);
  assert.equal(own.skills.find((row) => row.id === skillId)?.sent, true);
  const lead = callerOf(client, LEAD);
  for (const isMain of [true, false]) {
    const part = skills.filter((row) =>
      row.isOptional ? isMain && row.id === skillId : row.main === isMain,
    );
    const ratings = part.map((row) => ({ skillId: row.id, value: 1 }));
    await lead.save({ reviewId, ratings });
    await lead.send({ reviewId, skillIds: part.map((row) => row.id) });
    const sent = await leadSheet(client, LEAD, reviewId);
    assert.equal(roleProgress(sent.skills).sent, isMain ? 2 : 3);
    assert.deepEqual(
      sent.sends.map((row) => row.skills),
      isMain ? [2] : [1, 2],
    );
  }
  return { client, reviewId };
}

test("two sends count only required skills and the review levels agree with analysis", async (t) => {
  const { client, reviewId } = await sendLibrary(t);
  const { rows } = await peopleList(client, ADMIN);
  const row = required(rows.find((entry) => entry.personId === FILLING));
  const { roleScores } = await ratingsView(client, ADMIN, reviewId);
  const library = required(roleScores.find((score) => score.roleName === "Каталогизатор"));
  assert.equal(row.assessed, true);
  assert.equal(library.level, "Junior");
  assert.equal(row.roles[0]?.name, library.roleName);
  for (const role of row.roles) {
    const score = required(roleScores.find((entry) => entry.roleName === role.name));
    assert.equal(role.level, score.level);
  }
});
