// Teams, who checks whom, periods, rights and the journal.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { RoleScore } from "../../contract/role-scores.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  choiceOf,
  FILLING,
  LEAD,
  person,
  refusal,
  reviewerOf,
  reviewOf,
  talked,
  TALKING,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";
import { groupSheet } from "../review/group-sheet.ts";
import { openTestDatabase } from "../store/testing.fixtures.ts";
import { fillDemo } from "../training/hr.ts";
import { TRAINING_LEAD } from "../training/training-people.ts";
import { adminSheet } from "./admin-sheet.ts";
import { journalEntries } from "./journal.ts";
import { ratingsView } from "./ratings-view.ts";

const ANNA = "anna-berezova";
const MARIA = "maria-snegova";

test("only an administrator manages teams, tech leads, periods and rights", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  for (const viewer of [LEAD, person(TALKING)]) {
    const api = callerOf(client, viewer);
    const actions = [
      () => api.saveTeam({ name: "Ядро", leadId: null, memberIds: [] }),
      async () => api.assignReviewer(await choiceOf(client, reviewId, ANNA)),
      () => api.setAdmin({ personId: ANNA, isAdmin: true, changesSeen: 0 }),
      () => api.openPeriod(),
      () => api.closePeriod({ periodId: "any" }),
      () => adminSheet(client, viewer, "read"),
    ];
    for (const action of actions) {
      assert.equal(await refusal(action()), "Это доступно только администратору");
    }
  }
});

test("the tech lead of a team checks its people unless somebody else is named", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await client.review.updateMany({
    where: { personId: { in: [TALKING, ANNA] } },
    data: { reviewerId: null },
  });
  const memberIds = [TALKING, ANNA, WAITING];
  await api.saveTeam({ name: "Ядро", leadId: ANNA, memberIds });
  assert.equal(await reviewerOf(client, TALKING), ANNA);
  assert.equal(await reviewerOf(client, ANNA), null, "nobody checks themselves");
  assert.equal(await reviewerOf(client, WAITING), LEAD.personId, "a named tech lead stays");
  const { teams } = await adminSheet(client, ADMIN, "read");
  const team = required(teams.find(({ name }) => name === "Ядро"));
  assert.deepEqual([team.name, team.leadId, team.memberIds.length], ["Ядро", ANNA, 3]);
  await api.saveTeam({
    teamId: team.id,
    previousMembers: memberIds,
    name: "Ядро",
    leadId: MARIA,
    memberIds,
  });
  assert.equal(await reviewerOf(client, TALKING), MARIA);
  assert.equal(await reviewerOf(client, WAITING), LEAD.personId);
  const twin = api.saveTeam({ name: "Ядро", leadId: null, memberIds: [] });
  assert.equal(await refusal(twin), "Команда с таким названием уже есть");
  const stranger = api.saveTeam({ name: "Край", leadId: "nobody", memberIds: [] });
  assert.equal(await refusal(stranger), "Такого человека нет среди действующих");
});

test("a new period takes the tech lead of the team, or else the previous one", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.saveTeam({ name: "Ядро", leadId: ANNA, memberIds: [TALKING] });
  const { period } = await adminSheet(client, ADMIN, "read");
  assert.equal(await refusal(api.openPeriod()), "Сначала подведите итоги текущей оценки");
  await api.closePeriod({ periodId: required(period ?? undefined).id });
  await api.openPeriod();
  assert.equal(await reviewerOf(client, TALKING), ANNA);
  assert.equal(await reviewerOf(client, FILLING), LEAD.personId);
});

test("a new tech lead starts without the drafts and the journal names both", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, WAITING);
  const draft = { reviewId, skillId: "draft", side: "LEAD" as const, value: 1 };
  await client.rating.create({ data: { ...draft, authorId: LEAD.personId } });
  await callerOf(client, ADMIN).assignReviewer(await choiceOf(client, reviewId, ANNA));
  assert.equal(await client.rating.count({ where: { reviewId, side: "LEAD" } }), 0);
  const journal = await journalEntries(client, ADMIN, {});
  const change = "смена проверяющего: Ольга Ключева, Виктор Озеров → Анна Берёзова";
  assert.ok(journal.some(({ what }) => what === change));
  const own = callerOf(client, ADMIN).assignReviewer(await choiceOf(client, reviewId, WAITING));
  assert.equal(await refusal(own), "Человек не может проверять сам себя");
});

test("the rights of an administrator are given by another one and journalled", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const own = api.setAdmin({ personId: ADMIN.personId, isAdmin: false, changesSeen: 0 });
  assert.equal(await refusal(own), "Свои права администратора изменить нельзя");
  await api.setAdmin({ personId: ANNA, isAdmin: true, changesSeen: 0 });
  await api.setAdmin({ personId: ANNA, isAdmin: true, changesSeen: 0 });
  const person_ = await client.person.findUniqueOrThrow({ where: { id: ANNA } });
  assert.equal(person_.isAdmin, true);
  assert.equal(await client.auditEvent.count({ where: { action: "CHANGE_ACCESS" } }), 1);
});

test("a look goes into the journal once an hour, and the journal holds no marks", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  await adminSheet(client, ADMIN, "read");
  await adminSheet(client, ADMIN, "read");
  const where = { actorId: ADMIN.personId, action: "VIEW_RATINGS" as const };
  assert.equal(await client.auditEvent.count({ where }), 1);
  const journal = await journalEntries(client, ADMIN, {});
  const lines = journal.map(({ who, what }) => `${who}: ${what}`);
  // The number of the skills is the only number in it.
  const plain = lines.map((line) => line.replace(/, \d+ навык(?:а|ов)?$/u, ""));
  assert.ok(plain.includes("Самооценка отправлена: Игорь Лугов"));
  assert.ok(plain.includes("Виктор Озеров: отправлена оценка: Игорь Лугов"));
  assert.ok(
    plain.every((line) => !/\d/u.test(line)),
    reviewId,
  );
});

test("a screen without scores keeps no look", async (t) => {
  const client = await training(t);
  await talked(client);
  const looks = async (): Promise<number[]> => [
    await client.auditEvent.count({ where: { action: "VIEW_RATINGS" } }),
    await client.selfRead.count(),
  ];
  const before = await looks();
  const { people, topics } = await adminSheet(client, ADMIN, "skip");
  assert.ok(people.length > 0);
  assert.ok(people.every(({ points, differences }) => points === null && differences === null));
  assert.deepEqual(topics.people, []);
  assert.deepEqual(await looks(), before);
});

test("the list carries the differences the ratings of the person show", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  const { people } = await adminSheet(client, ADMIN, "read");
  const { skills } = await ratingsView(client, ADMIN, reviewId);
  const differing = skills.filter(
    ({ self, lead }) => self !== null && lead !== null && self !== lead,
  );
  assert.ok(differing.length > 0);
  assert.equal(people.find((row) => row.reviewId === reviewId)?.differences, differing.length);
});

/**
The points of every role of a review, as the analysis shows them.
*/
async function scoresOf(client: PrismaClient, reviewId: string): Promise<readonly RoleScore[]> {
  const { roleScores } = await ratingsView(client, ADMIN, reviewId);
  return roleScores;
}

test("the analysis has the points of every role on one scale", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  const roleScores = await scoresOf(client, reviewId);
  assert.ok(roleScores.some(({ points }) => points > 0));
  assert.ok(roleScores.every(({ points }) => points >= 0 && points <= 1000));
  const { people } = await adminSheet(client, ADMIN, "read");
  const row = required(people.find(({ reviewId: id }) => id === reviewId));
  const counted = required(roleScores.find(({ roleName }) => roleName === row.roleName));
  assert.equal(counted.points, row.points, "the analysis and the course count one score");
});

test("the words why a role has no level are read in the analysis", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  await client.rating.updateMany({ where: { reviewId }, data: { value: 0 } });
  const roleScores = await scoresOf(client, reviewId);
  const withoutLevel = roleScores.filter(({ level }) => level === null);
  assert.ok(withoutLevel.length > 0, "an open check leaves a role without a level");
  assert.ok(
    roleScores.every(({ level, levelReason }) => level !== null || levelReason !== null),
    "a missing level always carries the words why",
  );
});

test("the list names the level of the HR grade but never in the viewer's own row", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await fillDemo(client);
  await client.person.update({ where: { id: TRAINING_LEAD.id }, data: { isAdmin: true } });
  const { people } = await adminSheet(client, ADMIN_LEAD, "read");
  const own = required(people.find(({ personId }) => personId === TRAINING_LEAD.id));
  const anna = required(people.find(({ personId }) => personId === ANNA));
  assert.deepEqual([own.grade, own.gradeLevel], ["Senior", null]);
  assert.deepEqual([anna.grade, anna.gradeLevel], ["Senior", "Senior"]);
});

test("an employee and an assessed administrator get no points of the roles", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  const employee = ratingsView(client, person(TALKING), reviewId);
  assert.equal(await refusal(employee), "Это доступно только администратору");
  await client.person.update({ where: { id: TALKING }, data: { isAdmin: true } });
  const own = ratingsView(client, person(TALKING, { isAdmin: true }), reviewId);
  assert.notEqual(await refusal(own), "");
});

test("the journal hides from an administrator what their own rules hide", async (t) => {
  const client = await training(t);
  const lines = async (personId: string): Promise<string[]> => {
    const viewer = person(personId, { isAdmin: true });
    await adminSheet(client, viewer, "read");
    const journal = await journalEntries(client, viewer, {});
    return journal.map(({ who, what }) => `${who}: ${what}`.replace(/, \d+ навык(?:а|ов)?$/u, ""));
  };
  const assessed = await lines(TALKING);
  assert.ok(!assessed.includes("Виктор Озеров: отправлена оценка: Игорь Лугов"));
  const checking = await lines(LEAD.personId);
  assert.ok(!checking.includes("Самооценка отправлена: Ольга Ключева"));
  assert.ok(checking.includes("Самооценка отправлена: Игорь Лугов"), "answered every skill");
});

test("the group of a tech lead holds only their own marks", async (t) => {
  const client = await training(t);
  const group = required((await groupSheet(client, LEAD)) ?? undefined);
  const waiting = required(group.people.find(({ name }) => name === "Ольга Ключева"));
  assert.equal(waiting.answered.done, 0);
  assert.ok(group.topics.rows.length > 0);
  assert.equal(await groupSheet(client, person(TALKING)), null);
});
