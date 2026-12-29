// What an administrator may not do: to their own check, to a blind tech lead, to the last administrator.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  choiceOf,
  HOST,
  isReviewLock,
  LEAD,
  person,
  refusal,
  reviewerOf,
  reviewOf,
  shortCourse,
  skillsForLead,
  talked,
  TALKING,
  training,
  WAITING,
  watched,
} from "../review/blind.fixtures.ts";
import { resultSheet } from "../review/result-sheet.ts";
import { leadSheet } from "../review/sheets.ts";
import { talkSheet } from "../review/talk-sheet.ts";
import { adminSheet } from "./admin-sheet.ts";
import { journalEntries } from "./journal.ts";
import { ratingsView } from "./ratings-view.ts";

type Client = Awaited<ReturnType<typeof training>>;

const ANNA = "anna-berezova";
const MARIA = "maria-snegova";
const SECOND_TALKING = "pavel-roshchin";
const OWN_CHECK =
  "Проверяющий здесь вы или оценивают вас. Такое меняет другой администратор: никто не назначает проверку себе";
const READ_ALREADY = "Этот человек уже видел самооценку и не может стать проверяющим в этой оценке";
const TALK_STARTED = "Разговор начат, проверяющего не меняют";

async function makeAdmin(client: Client, personId: string): Promise<void> {
  await client.person.update({ where: { id: personId }, data: { isAdmin: true } });
}

/**
The tech lead of the training leaves their team, so that another one may be given to them.
*/
async function freeLead(client: Client): Promise<void> {
  await client.team.updateMany({ where: { leadId: LEAD.personId }, data: { leadId: null } });
}

async function journalOf(client: Client, personId: string): Promise<string[]> {
  const viewer = person(personId, { isAdmin: true });
  await adminSheet(client, viewer, "read");
  const journal = await journalEntries(client, viewer, {});
  return journal.map(({ who, what }) => `${who}: ${what}`);
}

test("an administrator does not change the check of their own rating", async (t) => {
  const client = await training(t);
  await makeAdmin(client, TALKING);
  const own = callerOf(client, person(TALKING, { isAdmin: true }));
  const reviewId = await reviewOf(client, TALKING);
  const choice = await choiceOf(client, reviewId, ANNA);
  assert.equal(await refusal(own.assignReviewer(choice)), OWN_CHECK);
  const team = own.saveTeam({ name: "Ядро", leadId: ANNA, memberIds: [TALKING] });
  assert.equal(await refusal(team), OWN_CHECK);
  assert.equal(await reviewerOf(client, TALKING), LEAD.personId);
});

test("a blind tech lead with admin rights cannot step aside, look and come back", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN_LEAD);
  const reviewId = await reviewOf(client, WAITING);
  const choice = await choiceOf(client, reviewId, ANNA);
  assert.equal(await refusal(api.assignReviewer(choice)), OWN_CHECK);
  await freeLead(client);
  await callerOf(client, ADMIN).saveTeam({
    name: "Ядро",
    leadId: LEAD.personId,
    memberIds: [WAITING],
  });
  const { id: teamId } = await client.team.findFirstOrThrow({ where: { name: "Ядро" } });
  const team = api.saveTeam({
    teamId,
    previousMembers: [LEAD.personId, WAITING],
    name: "Ядро",
    leadId: ANNA,
    memberIds: [WAITING],
  });
  assert.equal(await refusal(team), OWN_CHECK);
  await callerOf(client, ADMIN).assignReviewer(await choiceOf(client, reviewId, ANNA));
  const back = api.assignReviewer(await choiceOf(client, reviewId, LEAD.personId));
  assert.equal(await refusal(back), OWN_CHECK);
});

test("whoever has read a self-rating does not become the tech lead of that person", async (t) => {
  const client = await training(t);
  await makeAdmin(client, ANNA);
  await makeAdmin(client, MARIA);
  const other = callerOf(client, ADMIN);
  const reviewId = await reviewOf(client, WAITING);
  await ratingsView(client, person(ANNA, { isAdmin: true }), reviewId);
  const choice = await choiceOf(client, reviewId, ANNA);
  assert.equal(await refusal(other.assignReviewer(choice)), READ_ALREADY);
  await client.review.update({ where: { id: reviewId }, data: { reviewerId: null } });
  const team = other.saveTeam({ name: "Ядро", leadId: ANNA, memberIds: [WAITING] });
  assert.equal(await refusal(team), READ_ALREADY);
  await adminSheet(client, person(MARIA, { isAdmin: true }), "read");
  const talking = await reviewOf(client, SECOND_TALKING);
  const listed = other.assignReviewer(await choiceOf(client, talking, MARIA));
  assert.equal(await refusal(listed), READ_ALREADY);
});

test("the journal does not tell an assessed or a blind administrator who looked", async (t) => {
  const client = await training(t);
  await makeAdmin(client, TALKING);
  const reviewId = await talked(client);
  await talkSheet(client, HOST, reviewId);
  await ratingsView(client, ADMIN, await reviewOf(client, WAITING));
  await adminSheet(client, ADMIN, "read");
  const assessed = await journalOf(client, TALKING);
  assert.ok(!assessed.includes("Нина Полевая: просмотр оценок: Игорь Лугов"));
  assert.ok(!assessed.includes("Нина Полевая: просмотр баллов группы"));
  const blind = await journalOf(client, LEAD.personId);
  assert.ok(!blind.includes("Нина Полевая: просмотр оценок: Ольга Ключева"));
  assert.ok(!blind.includes("Нина Полевая: просмотр баллов группы"));
});

test("the analysis does not tell a blind tech lead of an issue", async (t) => {
  const client = await training(t);
  const { reviewId } = await shortCourse(client);
  const visible = async () => {
    const { period, people } = await adminSheet(client, ADMIN_LEAD, "analysis");
    const row = required(people.find((entry) => entry.reviewId === reviewId));
    assert.deepEqual([row.stage, row.points, row.level, row.isRead], [null, null, null, false]);
    assert.equal("withoutResult" in required(period), false);
    return { period, row };
  };
  const before = await visible();
  await callerOf(client, ADMIN).openTalk({ reviewId });
  await callerOf(client, ADMIN).issue({ reviewId });
  assert.deepEqual(await visible(), before);
});

test("a change of teams locks the teams and the reviews before it writes a person", async (t) => {
  const client = await training(t);
  const spy = watched(client);
  await callerOf(spy.client, ADMIN).saveTeam({ name: "Ядро", leadId: ANNA, memberIds: [TALKING] });
  const teams = spy.calls.findIndex(({ args }) => JSON.stringify(args).includes("LOCK TABLE"));
  const reviews = spy.calls.findIndex((call) => isReviewLock(call));
  const people = spy.calls.findIndex(
    ({ model, operation }) => model === "Person" && operation === "updateMany",
  );
  assert.ok(teams !== -1 && teams < reviews && reviews < people);
});

test("a period closed in the middle of a team change keeps its tech lead", async (t) => {
  const client = await training(t);
  await client.review.updateMany({ where: { personId: TALKING }, data: { reviewerId: null } });
  const spy = watched(client, ({ model, operation }, result) => {
    const isOpened = model === "Review" && operation === "findUnique";
    const row = result as { readonly period: object };
    return isOpened ? { ...row, period: { ...row.period, closedAt: new Date() } } : result;
  });
  await callerOf(spy.client, ADMIN).saveTeam({ name: "Ядро", leadId: ANNA, memberIds: [TALKING] });
  assert.equal(await reviewerOf(client, TALKING), null);
});

test("one administrator always stays, even when two take each other's rights", async (t) => {
  const client = await training(t);
  await makeAdmin(client, ANNA);
  const anna = person(ANNA, { isAdmin: true });
  const answers = await Promise.allSettled([
    callerOf(client, ADMIN).setAdmin({ personId: ANNA, isAdmin: false, changesSeen: 0 }),
    callerOf(client, anna).setAdmin({ personId: ADMIN.personId, isAdmin: false, changesSeen: 0 }),
  ]);
  assert.equal(answers.filter(({ status }) => status === "fulfilled").length, 1);
  assert.equal(await client.person.count({ where: { isAdmin: true } }), 1);
});

test("after the talk has started the tech lead does not change", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await freeLead(client);
  await api.saveTeam({ name: "Ядро", leadId: LEAD.personId, memberIds: [TALKING] });
  const { id: teamId } = await client.team.findFirstOrThrow({ where: { name: "Ядро" } });
  const reviewId = await talked(client);
  const change = api.assignReviewer(await choiceOf(client, reviewId, ANNA));
  assert.equal(await refusal(change), TALK_STARTED);
  await api.saveTeam({
    teamId,
    previousMembers: [LEAD.personId, TALKING],
    name: "Ядро",
    leadId: ANNA,
    memberIds: [TALKING],
  });
  assert.equal(await reviewerOf(client, TALKING), LEAD.personId);
});

test("a new tech lead who sends the answers has sent them", async (t) => {
  const client = await training(t);
  await makeAdmin(client, ANNA);
  const reviewId = await reviewOf(client, TALKING);
  const skills = await skillsForLead(client, reviewId);
  await callerOf(client, ADMIN).assignReviewer(await choiceOf(client, reviewId, ANNA));
  const anna = person(ANNA, { isAdmin: true, isReviewer: true });
  await callerOf(client, anna).recall({ reviewId });
  const { skills: sheet } = await leadSheet(client, anna, reviewId);
  const filled = new Set(sheet.map(({ id }) => id));
  const skillIds = [...skills.main, ...skills.rest].filter((id) => filled.has(id));
  await callerOf(client, anna).send({ reviewId, skillIds });
  const view = await ratingsView(client, anna, reviewId);
  assert.equal(view.reviewId, reviewId);
});

test("a second request to correct the same skill carries its own words", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  const host = callerOf(client, HOST);
  const { skills } = await leadSheet(client, LEAD, reviewId);
  const skill = required(skills.find(({ value }) => value !== null && value < 3));
  await host.requestCorrection({ reviewId, skillId: skill.id, reason: "Первая просьба" });
  const change = { reviewId, skillId: skill.id, value: 3 as const, reason: "Да" };
  await callerOf(client, LEAD).correct(change);
  await host.issue({ reviewId });
  await host.requestCorrection({ reviewId, skillId: skill.id, reason: "Вторая просьба" });
  const { toCorrect } = await leadSheet(client, LEAD, reviewId);
  assert.deepEqual(toCorrect, [{ skillId: skill.id, reason: "Вторая просьба" }]);
});

test("a team whose tech lead is removed from the database stays without one", async (t) => {
  const client = await training(t);
  const lead = await client.person.create({ data: { name: "Яна Временная" } });
  const team = await client.team.create({ data: { name: "Ядро", leadId: lead.id } });
  await client.person.delete({ where: { id: lead.id } });
  const left = await client.team.findUniqueOrThrow({ where: { id: team.id } });
  assert.equal(left.leadId, null);
});

test("the sheets of the talk, the result and the list are read under the lock of the review", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  await callerOf(client, HOST).issue({ reviewId });
  const sheets = [
    (spied: Client) => talkSheet(spied, HOST, reviewId),
    (spied: Client) => resultSheet(spied, HOST, reviewId),
    (spied: Client) => adminSheet(spied, ADMIN, "read"),
  ];
  for (const sheet of sheets) {
    const spy = watched(client);
    await sheet(spy.client);
    assert.equal(
      spy.calls.findIndex((call) => isReviewLock(call)),
      0,
    );
  }
});

test("a closed period keeps what was sent in the journal", async (t) => {
  const client = await training(t);
  const { period } = await adminSheet(client, ADMIN, "read");
  await callerOf(client, ADMIN).closePeriod({ periodId: required(period ?? undefined).id });
  const lines = await journalOf(client, ADMIN.personId);
  assert.ok(lines.some((line) => line.startsWith("Самооценка отправлена: Игорь Лугов, ")));
});

/**
The result of an assessed administrator is issued; the host then asks the tech lead to correct and issues again.
*/
async function issuedAndCorrected(client: Client): Promise<string> {
  await makeAdmin(client, TALKING);
  const reviewId = await talked(client);
  const host = callerOf(client, HOST);
  await host.issue({ reviewId });
  const { skills } = await leadSheet(client, LEAD, reviewId);
  const skillId = required(skills.find(({ value }) => value !== null && value < 3)?.id);
  await host.requestCorrection({ reviewId, skillId, reason: "Проверить" });
  await callerOf(client, LEAD).correct({ reviewId, skillId, value: 3, reason: "Да" });
  await host.issue({ reviewId });
  return reviewId;
}

test("the issued result of an assessed administrator is not read for their own row", async (t) => {
  const client = await training(t);
  const reviewId = await issuedAndCorrected(client);
  const spy = watched(client);
  await adminSheet(spy.client, person(TALKING, { isAdmin: true }), "read");
  const reads = spy.calls.filter(({ model }) => model === "IssuedResult");
  const own = reads.filter(
    ({ operation, args }) => operation === "findFirst" && JSON.stringify(args).includes(reviewId),
  );
  assert.ok(reads.length > 0);
  assert.deepEqual(own, []);
});

test("the journal of an assessed administrator says nothing of the issue of their own result", async (t) => {
  const client = await training(t);
  await issuedAndCorrected(client);
  const assessed = await journalOf(client, TALKING);
  assert.ok(assessed.every((line) => !line.includes("выдан итог: Игорь Лугов")));
  const other = await journalOf(client, ADMIN.personId);
  assert.ok(other.some((line) => line.includes("выдан итог: Игорь Лугов")));
});

test("the looks at the list stay hidden from an assessed administrator after the issue", async (t) => {
  const client = await training(t);
  await issuedAndCorrected(client);
  await adminSheet(client, ADMIN, "read");
  const line = "Нина Полевая: просмотр баллов группы";
  const assessed = await journalOf(client, TALKING);
  const other = await journalOf(client, ADMIN.personId);
  assert.ok(!assessed.includes(line));
  assert.ok(other.includes(line));
});

test("the marks of the tech lead wait during the talk, and the refusal does not name it", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  const skillId = "unknown";
  const save = callerOf(client, LEAD).save({ reviewId, ratings: [{ skillId, value: 1 }] });
  assert.equal(await refusal(save), "Изменить ответы сейчас нельзя");
});
