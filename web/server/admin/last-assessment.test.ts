// With no assessment open the administrator, and nobody else, reads the results of the last one.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { AdminRow } from "../../contract/admin.ts";
import type { ListedRole } from "../../contract/people.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import type { SignedIn } from "../auth/session.ts";
import { peopleList } from "../people-list/people-list.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  FILLING,
  LEAD,
  person,
  ratedSkillOf,
  refusal,
  reviewOf,
  talked,
  TALKING,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";
import { groupSheet } from "../review/group-sheet.ts";
import { talkSheet } from "../review/talk-sheet.ts";
import { dayOf } from "../review/wording.ts";
import { storedCatalog } from "../store/stored-catalog.ts";
import { TRAINING_LEAD } from "../training/training-people.ts";
import { adminSheet } from "./admin-sheet.ts";
import { ratingsView } from "./ratings-view.ts";

const NOT_ADMIN = "Это доступно только администратору";
const SUMMED_UP = "Итоги уже подведены";

async function sumUp(client: PrismaClient): Promise<void> {
  const { id } = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  await callerOf(client, ADMIN).closePeriod({ periodId: id });
}

/**
What every live book and card can change after the results are summed up.
*/
async function changeBooks(client: PrismaClient): Promise<void> {
  const before = await client.$transaction((store) => storedCatalog(store));
  await client.role.updateMany({ data: { minimum: 100 } });
  await client.roleSkill.updateMany({ data: { weight: 1 } });
  await client.level.updateMany({
    where: { fromPoints: { gt: 0 } },
    data: { fromPoints: { increment: 1 } },
  });
  const after = await client.$transaction((store) => storedCatalog(store));
  assert.notDeepEqual([after.skills, after.thresholds], [before.skills, before.thresholds]);
  const { role } = await client.person.findUniqueOrThrow({ where: { id: WAITING } });
  const other = await client.role.findFirstOrThrow({ where: { name: { not: role ?? "" } } });
  await client.person.updateMany({
    where: { id: TALKING },
    data: { ratingMode: "NONE", manualRole: other.name, assignedLevel: "" },
  });
}

/**
One mark the tech lead has corrected at the word of the administrator, so the review names who did it.
*/
async function corrected(client: PrismaClient, reviewId: string): Promise<string> {
  const { skills } = await ratingsView(client, ADMIN, reviewId);
  const skill = skills.find(({ lead }) => lead !== null && lead !== 1);
  const skillId = required(skill).id;
  await callerOf(client, ADMIN).requestCorrection({ reviewId, skillId, reason: "Да" });
  await callerOf(client, LEAD).correct({ reviewId, skillId, value: 1, reason: "Да" });
  return skillId;
}

/**
The words of what is missing differ in a closed assessment and have a test of their own.
*/
function wordless(row: AdminRow): AdminRow {
  return { ...row, pendingReason: "" };
}

function reasonless(role: ListedRole): ListedRole {
  return { ...role, reason: null };
}

test("a closed assessment says what is missing and awaits nobody", async (t) => {
  const client = await training(t);
  await sumUp(client);
  const { people } = await adminSheet(client, ADMIN, "analysis");
  const { rows } = await peopleList(client, ADMIN);
  const expected = [
    [WAITING, "нет оценки лида"],
    [FILLING, "самооценка не отправлена"],
  ] as const;
  for (const [personId, words] of expected) {
    const seen = required(people.find((row) => row.personId === personId));
    const listed = required(rows.find((row) => row.personId === personId));
    assert.equal(seen.pendingReason, words);
    assert.deepEqual([listed.isClosed, listed.roles[0]?.reason], [true, words]);
  }
  assert.doesNotMatch(JSON.stringify([people, rows]), /жд[её]т|в работе/u);
});

test("the analysis keeps the people and the numbers of the last assessment", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  const open = await adminSheet(client, ADMIN, "analysis");
  const view = await ratingsView(client, ADMIN, reviewId);
  assert.equal(open.closedOn, null);
  await sumUp(client);
  await changeBooks(client);
  const closed = await adminSheet(client, ADMIN, "analysis");
  assert.equal(closed.period, null);
  assert.equal(closed.closedOn, dayOf(new Date()));
  assert.ok(open.people.some(({ points }) => points !== null));
  assert.deepEqual(
    closed.people.map((row) => wordless(row)),
    open.people.map((row) => wordless(row)),
  );
  assert.deepEqual(closed.thresholds, open.thresholds);
  const { roleScores, skills } = await ratingsView(client, ADMIN, reviewId);
  assert.deepEqual([roleScores, skills], [view.roleScores, view.skills]);
});

test("the list of people keeps the role and the level of the last assessment", async (t) => {
  const client = await training(t);
  const open = await peopleList(client, ADMIN);
  await sumUp(client);
  await changeBooks(client);
  const added = await callerOf(client, ADMIN).createPerson({ name: "Проба Каменец" });
  const { period, rows } = await peopleList(client, ADMIN);
  assert.equal(period, null);
  for (const before of open.rows) {
    const after = required(rows.find(({ personId }) => personId === before.personId));
    assert.equal(after.role, before.role);
    assert.deepEqual(
      after.roles.map((row) => reasonless(row)),
      before.roles.map((row) => reasonless(row)),
      before.name,
    );
    assert.deepEqual([after.sides, after.assessed], [before.sides, before.assessed]);
    assert.notEqual(after.canRate, true, "nobody is rated any more");
  }
  const fresh = required(rows.find(({ personId }) => personId === added.personId));
  assert.deepEqual([fresh.reviewId, fresh.assessed, fresh.roles], [null, null, []]);
});

test("the dashboard learns only that there are results to open", async (t) => {
  const client = await training(t);
  const open = await peopleList(client, ADMIN, "summary");
  assert.equal(open.hasPastResults, false);
  await sumUp(client);
  const { hasPastResults, rows } = await peopleList(client, ADMIN, "summary");
  assert.equal(hasPastResults, true);
  assert.ok(rows.every(({ reviewId, assessed }) => reviewId === null && assessed === null));
});

test("a removed person and one the assessment left out are not among the results", async (t) => {
  const client = await training(t);
  await client.person.update({ where: { id: WAITING }, data: { ratingMode: "NONE" } });
  await sumUp(client);
  await client.person.update({ where: { id: WAITING }, data: { ratingMode: "LEAD" } });
  await client.person.update({ where: { id: TALKING }, data: { deletedAt: new Date() } });
  const { people } = await adminSheet(client, ADMIN, "analysis");
  const { rows } = await peopleList(client, ADMIN);
  const ids = new Set(people.map(({ personId }) => personId));
  assert.ok(ids.has(FILLING));
  assert.ok(!ids.has(TALKING) && !ids.has(WAITING));
  assert.ok(rows.every(({ personId }) => personId !== TALKING));
  assert.equal(rows.find(({ personId }) => personId === WAITING)?.reviewId, null);
});

test("a closed assessment is compared with the grade of today", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  const seen = async (): Promise<AdminRow> => {
    const { people } = await adminSheet(client, ADMIN, "analysis");
    return required(people.find((row) => row.reviewId === reviewId));
  };
  const { level, points } = await seen();
  const name = required(level ?? undefined);
  // The levels stand in the books once the catalogue is asked for.
  await client.$transaction((store) => storedCatalog(store));
  const own = await client.level.findFirstOrThrow({ where: { name } });
  const other = await client.level.findFirstOrThrow({ where: { name: { not: name } } });
  const data = { name: "Проба", expectedLevelId: own.id, position: 1 };
  const grade = await client.grade.create({ data });
  await client.person.update({ where: { id: TALKING }, data: { gradeId: grade.id } });
  await sumUp(client);
  const before = await seen();
  assert.deepEqual([before.gradeLevel, before.verdict], [name, "match"]);
  await client.grade.update({ where: { id: grade.id }, data: { expectedLevelId: other.id } });
  const after = await seen();
  assert.equal(after.gradeLevel, other.name);
  assert.ok(after.verdict === "above" || after.verdict === "below");
  assert.deepEqual([after.level, after.points], [level, points]);
});

test("a request left without an answer stays readable after the results", async (t) => {
  const client = await training(t);
  const issued = person("anna-berezova");
  const reviewId = await reviewOf(client, issued.personId);
  const skillId = await ratedSkillOf(client, issued);
  await callerOf(client, issued).ask({ reviewId, skillId, example: "Пример" });
  const open = await talkSheet(client, ADMIN, reviewId);
  await sumUp(client);
  const closed = await talkSheet(client, ADMIN, reviewId);
  assert.deepEqual(
    closed.requests.map(({ state, example }) => [state, example]),
    [["asked", "Пример"]],
  );
  assert.deepEqual(closed.requests, open.requests);
});

test("a removed reviewer is named nowhere, and their marks still count", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  const skillId = await corrected(client, reviewId);
  const before = await adminSheet(client, ADMIN, "analysis");
  await sumUp(client);
  await client.person.update({ where: { id: LEAD.personId }, data: { deletedAt: new Date() } });
  const { people } = await adminSheet(client, ADMIN, "analysis");
  const row = required(people.find((one) => one.reviewId === reviewId));
  const view = await ratingsView(client, ADMIN, reviewId);
  const talk = await talkSheet(client, ADMIN, reviewId);
  assert.ok(view.changes.some((change) => change.skillId === skillId));
  assert.equal(row.points, before.people.find((one) => one.reviewId === reviewId)?.points);
  const answers = JSON.stringify([row, view, talk]);
  assert.ok(!answers.includes(TRAINING_LEAD.id) && !answers.includes(TRAINING_LEAD.name));
  const { reviewerId } = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  assert.equal(reviewerId, LEAD.personId, "the check itself stays");
});

test("a new assessment puts the last one away", async (t) => {
  const client = await training(t);
  await sumUp(client);
  await callerOf(client, ADMIN).openPeriod();
  const { closedOn, period, people } = await adminSheet(client, ADMIN, "analysis");
  assert.equal(closedOn, null);
  assert.notEqual(period, null);
  const talking = required(people.find(({ personId }) => personId === TALKING));
  assert.equal(talking.reviewId, await reviewOf(client, TALKING));
  assert.equal(talking.points, null);
  const { hasPastResults } = await peopleList(client, ADMIN, "summary");
  assert.equal(hasPastResults, false);
});

/**
Everything the results are read by, for somebody who is not an administrator.
*/
async function expectNothing(
  client: PrismaClient,
  viewer: SignedIn,
  reviewId: string,
): Promise<void> {
  const reads = [
    adminSheet(client, viewer, "analysis"),
    peopleList(client, viewer),
    peopleList(client, viewer, "summary"),
    ratingsView(client, viewer, reviewId),
    callerOf(client, viewer).people(),
  ];
  for (const read of reads) assert.equal(await refusal(read), NOT_ADMIN);
}

test("the tech lead gets nothing of the last assessment", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  await sumUp(client);
  await expectNothing(client, LEAD, reviewId);
  assert.equal(await groupSheet(client, LEAD), null);
});

test("the employee gets nothing of the last assessment", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  await sumUp(client);
  await expectNothing(client, person(TALKING), reviewId);
});

test("an administrator still learns neither their own result nor one held back", async (t) => {
  const client = await training(t);
  await talked(client);
  await sumUp(client);
  const cases = [
    { viewer: person(TALKING, { isAdmin: true }), hidden: TALKING },
    { viewer: ADMIN_LEAD, hidden: WAITING },
  ];
  for (const { viewer, hidden } of cases) {
    const { people } = await adminSheet(client, viewer, "analysis");
    const row = required(people.find(({ personId }) => personId === hidden));
    assert.deepEqual([row.stage, row.points, row.level], [null, null, null]);
    const { rows } = await peopleList(client, viewer);
    const listed = required(rows.find(({ personId }) => personId === hidden));
    assert.deepEqual([listed.state, listed.roles, listed.reviewId], ["hidden", [], null]);
  }
});

test("the server takes no change of the last assessment", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  const skillId = await ratedSkillOf(client, person(TALKING));
  await sumUp(client);
  const before = await client.rating.findMany({ where: { reviewId } });
  const [admin, lead, own] = [ADMIN, LEAD, person(TALKING)].map((viewer) =>
    callerOf(client, viewer),
  );
  const ratings = [{ skillId, value: 1 as const }];
  const skillIds = [skillId];
  const reason = "Да";
  const changes = {
    openTalk: admin?.openTalk({ reviewId }),
    saveAgreement: admin?.saveAgreement({ reviewId, agreement: reason }),
    requestCorrection: admin?.requestCorrection({ reviewId, skillId, reason }),
    issue: admin?.issue({ reviewId }),
    answer: admin?.answer({ reviewId, requestId: "any", isAccepted: true, reply: reason }),
    adminSave: admin?.adminSave({ reviewId, ratings }),
    adminSend: admin?.adminSend({ reviewId, skillIds }),
    assignReviewer: admin?.assignReviewer({
      reviewId,
      reviewerId: WAITING,
      reviewerWas: LEAD.personId,
    }),
    correct: lead?.correct({ reviewId, skillId, value: 1, reason }),
    leadSave: lead?.save({ reviewId, ratings }),
    leadSend: lead?.send({ reviewId, skillIds }),
    ownSave: own?.saveOwn({
      reviewId,
      expected: "initial",
      requestId: crypto.randomUUID(),
      ratings,
    }),
    ownTakePrevious: own?.fillPrevious({
      reviewId,
      expected: "initial",
      requestId: crypto.randomUUID(),
    }),
    ask: own?.ask({ reviewId, skillId, example: reason }),
  };
  for (const [name, change] of Object.entries(changes)) {
    assert.equal(await refusal(required(change)), SUMMED_UP, name);
  }
  await assert.rejects(required(own).send({ reviewId, skillIds }), /не видна/u);
  for (const caller of [lead, own]) {
    assert.notEqual(await refusal(required(caller).recall({ reviewId })), "");
  }
  assert.deepEqual(await client.rating.findMany({ where: { reviewId } }), before);
});

test("renaming a grade level preserves the closed assessment verdict", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  const catalog = await client.$transaction((store) => storedCatalog(store));
  await client.period.updateMany({ where: { closedAt: null }, data: { catalog } });
  const seen = async () => {
    const { people } = await adminSheet(client, ADMIN, "analysis");
    return required(people.find((row) => row.reviewId === reviewId));
  };
  const { level } = await seen();
  const name = required(level ?? undefined);
  const { id } = await client.level.findFirstOrThrow({ where: { name } });
  const data = { name: "Проба", expectedLevelId: id, position: 1 };
  const grade = await client.grade.create({ data });
  await client.person.update({ where: { id: TALKING }, data: { gradeId: grade.id } });
  await sumUp(client);
  const before = await seen();
  assert.equal(before.verdict, "match");
  await client.level.update({ where: { id }, data: { name: "Новый уровень" } });
  const after = await seen();
  assert.deepEqual([after.gradeLevel, after.verdict], [name, "match"]);
});
