// One person has one role, one level, one grade and one state on every screen of the administrator.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { teamCard } from "../admin/teams.ts";
import { personView } from "../person/card-view.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  FILLING,
  LEAD,
  person,
  reviewOf,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";
import { selfSheet } from "../review/sheets.ts";
import { peopleList } from "./people-list.ts";

/**
The role, the state and the draft of a person as their team names them; nothing without a team.
*/
async function inTeam(client: Awaited<ReturnType<typeof training>>, personId: string) {
  const { teamId } = await client.person.findUniqueOrThrow({ where: { id: personId } });
  if (teamId === null) return [];
  const { members } = await teamCard(client, ADMIN, teamId);
  return members.filter((member) => member.personId === personId);
}

test("the role, the grade and the state agree on every screen", async (t) => {
  const client = await training(t);
  const { people } = await adminSheet(client, ADMIN, "read");
  const { rows } = await peopleList(client, ADMIN);
  assert.ok(people.length > 0);
  for (const { personId, roleName, grade: listedGrade } of people) {
    const listed = required(rows.find((row) => row.personId === personId));
    const view = await personView(client, ADMIN, personId);
    assert.deepEqual([listed.role, view.role], [roleName, roleName]);
    assert.equal(listedGrade, listed.grade, personId);
    for (const { role, state, draft } of [view, ...(await inTeam(client, personId))]) {
      assert.deepEqual([role, state, draft], [roleName, listed.state, listed.draft], personId);
    }
  }
});

test("the level is the one of the course of the period, and a draft has the same count", async (t) => {
  const client = await training(t);
  const { people } = await adminSheet(client, ADMIN, "read");
  const { rows } = await peopleList(client, ADMIN);
  // The course of the period names a level only where it shows points.
  const scored = people.filter(({ points }) => points !== null);
  assert.ok(scored.length > 0);
  for (const { personId, reviewId, roleName, level } of scored) {
    const { roleScores } = await ratingsView(client, ADMIN, reviewId);
    const counted = required(
      roleScores.find(({ roleName: name }) => name === roleName),
      personId,
    );
    assert.equal(counted.level, level, personId);
  }
  const filling = required(people.find(({ stage }) => stage === "filling"));
  const listed = required(rows.find(({ personId }) => personId === filling.personId));
  assert.deepEqual(listed.draft, filling.filled);
});

test("the role breakdown waits for the lead just like the analysis and people", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, WAITING);
  const { people } = await adminSheet(client, ADMIN, "analysis");
  const row = required(people.find(({ personId }) => personId === WAITING));
  assert.deepEqual([row.level, row.points, row.matches], [null, null, undefined]);
  assert.equal(row.pendingReason, "ждёт оценки лида");
  const { rows } = await peopleList(client, ADMIN);
  const listed = required(rows.find(({ personId }) => personId === WAITING));
  assert.equal(listed.roles[0]?.reason, row.pendingReason);
  const { roleScores } = await ratingsView(client, ADMIN, reviewId);
  assert.equal(roleScores.length, 0);
});

test("an empty sheet is not started, and the first mark makes it a draft", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, FILLING);
  const stateNow = async (): Promise<unknown> => {
    const view = await personView(client, ADMIN, FILLING);
    assert.equal(view.reviewId, reviewId, "the card leads to the analysis");
    return view.draft;
  };
  const sheet = required(await selfSheet(client, person(FILLING)));
  const needed = sheet.skills.filter((skill) => !skill.isOptional);
  assert.deepEqual(await stateNow(), { done: 1, total: needed.length });
  await client.rating.deleteMany({ where: { reviewId } });
  assert.equal(await stateNow(), null);
});

test("people and analysis agree before and after a reviewer starts a draft", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, FILLING);
  async function check(expected: string): Promise<void> {
    const { rows } = await peopleList(client, ADMIN);
    const { people } = await adminSheet(client, ADMIN, "read");
    const listed = required(rows.find((row) => row.personId === FILLING));
    const analysis = required(people.find((row) => row.reviewId === reviewId));
    assert.equal(listed.roles[0]?.reason, expected);
    assert.equal(analysis.pendingReason, expected);
  }
  await check("самооценка в работе");
  const { skillId } = await client.rating.findFirstOrThrow({ where: { reviewId, side: "SELF" } });
  await client.rating.create({
    data: { reviewId, skillId, side: "LEAD", authorId: LEAD.personId, value: 1 },
  });
  await check("обе оценки в работе");
  await client.rating.deleteMany({ where: { reviewId, side: "SELF" } });
  await check("самооценка не начата");
});

test("the wait for the lead is shared and a blind reviewer sees neither draft", async (t) => {
  const client = await training(t);
  for (const viewer of [ADMIN, ADMIN_LEAD]) {
    const { rows } = await peopleList(client, viewer);
    const { people } = await adminSheet(client, viewer, "read");
    const card = required(rows.find((row) => row.personId === WAITING));
    const analysis = required(people.find((row) => row.personId === WAITING));
    if (viewer === ADMIN_LEAD) {
      assert.equal(card.state, "hidden");
      assert.deepEqual(card.roles, []);
      assert.equal(analysis.stage, null);
      assert.equal(analysis.pendingReason, undefined);
    } else {
      assert.equal(card.roles[0]?.reason, "ждёт оценки лида");
      assert.equal(analysis.pendingReason, card.roles[0].reason);
    }
  }
});
