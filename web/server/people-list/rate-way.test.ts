// What the dashboard may offer for a person: the sheet to rate them, the analysis, or nothing.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PeopleListRow } from "../../contract/people.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { leadPerson } from "../person/lead-view.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  LEAD,
  person,
  reviewOf,
  skillsForLead,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";
import { leadSheet } from "../review/sheets.ts";
import { peopleList } from "./people-list.ts";

const ISSUED = "anna-berezova";
const RESULT_STAGES: ReadonlySet<string | null> = new Set(["issued", "reconsidering"]);

async function rowFor(
  client: PrismaClient,
  viewer: typeof ADMIN,
  personId: string,
): Promise<PeopleListRow> {
  const { rows } = await peopleList(client, viewer, "summary");
  return required(rows.find((row) => row.personId === personId));
}

/**
The tech lead explains one main skill instead of rating it and gives numbers to the other ones.
*/
async function issueWithoutOneNumber(client: PrismaClient): Promise<void> {
  const reviewId = await reviewOf(client, WAITING);
  const { main } = await skillsForLead(client, reviewId);
  const [silent, ...rest] = main;
  const refused = { skillId: required(silent), cannotRate: true, note: "Не работали вместе" };
  const ratings = [refused, ...rest.map((skillId) => ({ skillId, value: 2 }))];
  await callerOf(client, LEAD).save({ reviewId, ratings });
  await callerOf(client, LEAD).send({ reviewId, skillIds: main });
  const row = await rowFor(client, ADMIN, WAITING);
  assert.deepEqual([row.assessed, row.isLeadSent, row.isIssued], [true, true, false]);
  await callerOf(client, ADMIN).openTalk({ reviewId });
  await callerOf(client, ADMIN).issue({ reviewId });
}

test("the reviewer finishes but the self-rating has not started", async (t) => {
  const client = await training(t);
  const personId = LEAD.personId;
  const before = await rowFor(client, ADMIN, personId);
  assert.deepEqual(
    [before.state, before.reviewId, before.assessed, before.canRate],
    ["hidden", null, null, null],
  );
  // The address of the dashboard finds the sheet by the person, without the hidden review.
  const { reviewId } = await leadPerson(client, ADMIN, personId);
  const { skills } = await leadSheet(client, ADMIN, reviewId);
  const skillIds = skills.map(({ id }) => id);
  const api = callerOf(client, ADMIN);
  await api.save({ reviewId, ratings: skillIds.map((skillId) => ({ skillId, value: 2 })) });
  await api.send({ reviewId, skillIds });
  const after = await rowFor(client, ADMIN, personId);
  assert.deepEqual([after.reviewId, after.assessed, after.canRate], [reviewId, false, false]);
  assert.equal(after.pendingReason, "самооценка не начата");
  assert.equal(after.isIssued, false, "a finished rating is no issued result");
  const { personName } = await ratingsView(client, ADMIN, reviewId);
  assert.equal(personName, after.name);
});

test("a visible row tells of the issue, and its roles wait for nobody after it", async (t) => {
  const client = await training(t);
  const open = await rowFor(client, ADMIN, WAITING);
  assert.deepEqual([open.assessed, open.isIssued], [false, false]);
  const prior = await peopleList(client, ADMIN, "summary");
  const gaps = required(required(prior.period).checkpoint).incomplete;
  assert.ok(gaps > 0);
  await issueWithoutOneNumber(client);
  const next = await peopleList(client, ADMIN, "summary");
  assert.equal(required(required(next.period).checkpoint).incomplete, gaps);
  const { rows } = await peopleList(client, ADMIN);
  const issued = required(rows.find((row) => row.personId === WAITING));
  assert.deepEqual([issued.assessed, issued.isIssued], [true, true]);
  assert.notEqual(issued.reviewId, null);
  assert.ok(issued.roles.length > 0);
  assert.ok(issued.roles.every(({ reason }) => reason !== "ждёт оценки лида"));
});

test("before the issue every administrator reads one state of a person", async (t) => {
  const client = await training(t);
  const personId = LEAD.personId;
  const reviewId = await reviewOf(client, personId);
  const { skills } = await leadSheet(client, ADMIN, reviewId);
  const skillIds = skills.map(({ id }) => id);
  const note = "Не работали вместе";
  const api = callerOf(client, ADMIN);
  const ratings = skillIds.map((skillId) => ({ skillId, cannotRate: true, note }));
  await api.save({ reviewId, ratings });
  await api.send({ reviewId, skillIds });
  for (const viewer of [ADMIN, person(ISSUED, { isAdmin: true })]) {
    const { assessed, isIssued } = await rowFor(client, viewer, personId);
    assert.deepEqual([assessed, isIssued], [false, false], viewer.personId);
  }
});

test("a hidden row is the same before the issue and after it", async (t) => {
  const client = await training(t);
  const before = await rowFor(client, ADMIN_LEAD, WAITING);
  await issueWithoutOneNumber(client);
  assert.equal(before.isIssued, null);
  assert.deepEqual(await rowFor(client, ADMIN_LEAD, WAITING), before);
  const own = await rowFor(client, person(ISSUED, { isAdmin: true }), ISSUED);
  assert.deepEqual(
    [own.canRate, own.isIssued, own.reviewId, own.assessed],
    [null, null, null, null],
  );
});

test("the dashboard and the analysis show the same issued results to each viewer", async (t) => {
  const client = await training(t);
  await issueWithoutOneNumber(client);
  for (const viewer of [ADMIN, ADMIN_LEAD, person(ISSUED, { isAdmin: true })]) {
    const { people } = await adminSheet(client, viewer, "analysis");
    const { period, rows } = await peopleList(client, viewer, "summary");
    assert.equal("withoutResult" in required(period), false);
    const shown = rows.filter((row) => row.isIssued).map((row) => row.personId);
    const issued = people.filter((row) => RESULT_STAGES.has(row.stage)).map((row) => row.personId);
    assert.deepEqual(new Set(shown), new Set(issued), viewer.personId);
  }
});
