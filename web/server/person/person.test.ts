// The card, the journal, the team view and the administrator's own rating: who sees what.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import {
  ADMIN,
  choiceOf,
  FILLING,
  HOST,
  LEAD,
  person,
  refusal,
  reviewerOf,
  reviewOf,
  shortCourse,
  talked,
  TALKING,
  training,
  WAITING,
  watched,
} from "../review/blind.fixtures.ts";
import { groupSheet } from "../review/group-sheet.ts";
import { leadSheet, selfSheet } from "../review/sheets.ts";
import { adminSaveRatings, adminSendRatings, adminSheetForPerson } from "./admin-sheet.ts";
import { personCard, savePerson } from "./card-view.ts";
import { leadPerson, leadTeam } from "./lead-view.ts";
import { myCard, myJournal, personalJournalScreen } from "./my-card.ts";

const NOT_ADMIN = "Это доступно только администратору";
const FOREIGN = "Такой оценки нет или она вам не видна";
const ANNA = "anna-berezova";
const MARIA = "maria-snegova";
const BY_TEXT = (first: string, second: string): number => (first < second ? -1 : 1);

test("the own card carries the job and the grade and nothing else", async (t) => {
  const client = await training(t);
  const card = await myCard(client, person(WAITING));
  assert.deepEqual(Object.keys(card).toSorted(BY_TEXT), [
    "email",
    "grade",
    "jobTitle",
    "lead",
    "name",
    "team",
  ]);
});

test("the own journal keeps the administrator's rating to itself", async (t) => {
  const client = await training(t);
  const before = await myJournal(client, person(WAITING));
  await client.auditEvent.create({
    data: { actorId: ADMIN.personId, action: "RATE_AS_ADMIN", targetId: WAITING },
  });
  const after = await myJournal(client, person(WAITING));
  const screen = await personalJournalScreen(client, person(WAITING));
  assert.equal(screen.hasSheet, true);
  assert.deepEqual(screen.entries, after);
  assert.equal(
    after.filter(({ what }) => what.includes("оценка администратора")).length,
    before.filter(({ what }) => what.includes("оценка администратора")).length,
  );
  assert.equal(after.filter(({ who, what }) => (who + what).includes("ADMIN")).length, 0);
});

test("the state of the card says not started, sent or rated", async (t) => {
  const client = await training(t);
  const state = async (personId: string): Promise<string> => {
    const { view } = await personCard(client, ADMIN, personId);
    return view.state;
  };
  assert.equal(await state(FILLING), "none");
  assert.equal(await state(WAITING), "sent");
  assert.equal(await state("igor-lugov"), "rated");
});

test("the analysis counts the roles of the period in points of one scale", async (t) => {
  const client = await training(t);
  const { options, prevId, nextId } = await personCard(client, ADMIN, "igor-lugov");
  assert.ok(options.teams.length >= 2);
  assert.ok(prevId !== null || nextId !== null);
  const { roleScores } = await ratingsView(client, ADMIN, await reviewOf(client, "igor-lugov"));
  assert.ok(roleScores.length > 0);
  for (const score of roleScores) {
    assert.ok(score.points >= 0 && score.points <= 1000, score.roleName);
  }
});

test("the card of a rated person carries the facts, the state and the journal", async (t) => {
  const client = await training(t);
  const { view } = await personCard(client, ADMIN, TALKING);
  assert.deepEqual(Object.keys(view).toSorted(BY_TEXT), [
    "draft",
    "email",
    "gradeId",
    "isFemale",
    "jobTitleId",
    "journal",
    "leadName",
    "manualRole",
    "name",
    "personId",
    "products",
    "ratingMode",
    "reviewId",
    "reviewerId",
    "rights",
    "role",
    "state",
    "team",
  ]);
});

test("opening the card reads no ratings and does not bar the administrator from checking", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, WAITING);
  const spy = watched(client);
  const { view } = await personCard(spy.client, ADMIN, WAITING);
  const views = spy.calls.filter(
    ({ model, operation, args }) =>
      (model === "SelfRead" && operation === "createMany") ||
      (model === "AuditEvent" &&
        operation === "create" &&
        JSON.stringify(args).includes("VIEW_RATINGS")),
  );
  assert.deepEqual(views, [], "the card neither reads the self-rating nor records a look");
  assert.equal(await client.selfRead.count({ where: { reviewId, readerId: ADMIN.personId } }), 0);
  assert.ok(
    view.journal.every(({ what }) => !what.includes("просмотр оценок")),
    "the journal of the card knows no look that was not made",
  );
  // Another administrator may still give the check to this administrator: the card has shown
  // them nothing of the self-rating, and the old refusal "already seen the self-rating" does not come.
  await callerOf(client, ADMIN).setAdmin({ personId: ANNA, isAdmin: true, changesSeen: 0 });
  await callerOf(client, person(ANNA, { isAdmin: true })).assignReviewer(
    await choiceOf(client, reviewId, ADMIN.personId),
  );
  assert.equal(await reviewerOf(client, WAITING), ADMIN.personId);
});

test("the card gives nothing to a tech lead or an employee", async (t) => {
  const client = await training(t);
  const employee = person(FILLING);
  assert.equal(await refusal(personCard(client, LEAD, WAITING)), NOT_ADMIN);
  assert.equal(await refusal(personCard(client, employee, FILLING)), NOT_ADMIN);
});

test("the administrator's sent marks close the state of a waiting person", async (t) => {
  const client = await training(t);
  const sheet = await adminSheetForPerson(client, ADMIN, WAITING);
  const main = sheet.skills.filter(({ main }) => main).map(({ id }) => id);
  const reviewId = required(sheet.reviewId);
  await adminSaveRatings(
    client,
    { viewer: ADMIN, reviewId },
    main.map((skillId) => ({ skillId, value: 3 })),
  );
  await adminSendRatings(client, { viewer: ADMIN, reviewId }, main);
  const { view } = await personCard(client, ADMIN, WAITING);
  assert.equal(view.state, "rated");
});

test("a tech lead rates their people and no others", async (t) => {
  const client = await training(t);
  const rows = await leadTeam(client, LEAD);
  assert.ok(rows.length > 0);
  assert.ok(rows.every(({ personId }) => personId !== LEAD.personId));
  // The row of the list leads straight to the sheet, so each row must carry its review.
  assert.ok(rows.every(({ reviewId }) => reviewId.length > 0));
  const waiting = rows.filter(({ ratedAt }) => ratedAt === null);
  assert.deepEqual(
    rows.map(({ ratedAt }) => ratedAt === null),
    [
      ...waiting.map(() => true),
      ...rows.filter(({ ratedAt }) => ratedAt !== null).map(() => false),
    ],
  );
  const one = await leadPerson(client, LEAD, WAITING);
  assert.deepEqual(Object.keys(one).toSorted(BY_TEXT), [
    "jobTitle",
    "journal",
    "name",
    "otherLead",
    "personId",
    "ratedAt",
    "reviewId",
  ]);
  assert.equal(await refusal(leadPerson(client, LEAD, LEAD.personId)), FOREIGN);
});

test("the employee and the tech lead do not read the HR grade and the role in a journal", async (t) => {
  const client = await training(t);
  const { view, options } = await personCard(client, ADMIN, WAITING);
  const grade = await client.grade.create({ data: { name: "Выдуманный грейд", position: 1 } });
  await savePerson(client, ADMIN, {
    personId: WAITING,
    name: view.name,
    jobTitleId: view.jobTitleId,
    gradeId: grade.id,
    teamId: view.team?.id ?? null,
    manualRole: required(options.roles[0]),
  });
  const own = await myJournal(client, person(WAITING));
  const lead = await leadPerson(client, LEAD, WAITING);
  assert.ok(lead.journal.some(({ what }) => what.startsWith("изменены данные")));
  assert.ok(own.every(({ what }) => !what.startsWith("изменены данные")));
  for (const { what } of [...own, ...lead.journal]) assert.doesNotMatch(what, /грейд|роль/u);
  const admin = await personCard(client, ADMIN, WAITING);
  assert.ok(admin.view.journal.some(({ what }) => what.includes("грейд HR")));
});

test("a fresh base offers the roles on the card, and the own card names no period role", async (t) => {
  const client = await training(t);
  const { options } = await personCard(client, ADMIN, WAITING);
  assert.ok(options.roles.length > 0);
  await client.person.update({ where: { id: TALKING }, data: { isAdmin: true } });
  const { view } = await personCard(client, person(TALKING, { isAdmin: true }), TALKING);
  assert.equal(view.role, null);
});

test("the sent mark of the administrator counts, and the employee and the lead see nothing of it", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  const seenByOthers = async (): Promise<string> =>
    JSON.stringify([
      await selfSheet(client, person(TALKING)),
      await leadSheet(client, LEAD, reviewId),
      await groupSheet(client, LEAD),
    ]);
  const before = await seenByOthers();
  const sheet = await adminSheetForPerson(client, ADMIN, TALKING);
  const main = sheet.skills.filter(({ main }) => main).map(({ id }) => id);
  const marks = main.map((skillId) => ({ skillId, value: 2 as const, note: "Админ" }));
  await adminSaveRatings(client, { viewer: ADMIN, reviewId }, marks);
  await adminSendRatings(client, { viewer: ADMIN, reviewId }, main);
  assert.equal(await seenByOthers(), before);
  const spy = watched(client);
  await callerOf(spy.client, HOST).issue({ reviewId });
  const issued = await client.issuedResult.findFirstOrThrow({ where: { reviewId } });
  const { skills } = issued.content as { skills: { id: string; lead: number; leadNote: string }[] };
  const counted = skills.filter(({ id }) => main.includes(id));
  assert.ok(counted.length > 0);
  assert.ok(counted.every(({ lead, leadNote }) => lead === 2 && leadNote === "Админ"));
});

test("the own card names whoever checks in the open period, not the team lead alone", async (t) => {
  const client = await training(t);
  // The lead leads his own team, so the team alone would name nobody above him; the period does.
  const card = await myCard(client, LEAD);
  assert.equal(card.lead, "Нина Полевая");
  // Nina is the reviewer of this check herself, so another administrator moves it.
  const reviewId = await reviewOf(client, LEAD.personId);
  await callerOf(client, ADMIN).setAdmin({ personId: ANNA, isAdmin: true, changesSeen: 0 });
  await callerOf(client, person(ANNA, { isAdmin: true })).assignReviewer(
    await choiceOf(client, reviewId, MARIA),
  );
  const moved = await myCard(client, LEAD);
  assert.equal(moved.lead, "Мария Снегова");
});

test("the own journal of a tech lead holds his own sends and none of another's work", async (t) => {
  const client = await training(t);
  await shortCourse(client);
  const lead = await myJournal(client, LEAD);
  assert.ok(
    lead.some(({ what }) => what.startsWith("отправлена оценка: Ольга Ключева, ")),
    "the lead hears of the mark he sent about his person",
  );
  const own = await myJournal(client, person(WAITING));
  assert.ok(
    own.every(({ who, what }) => !(who === "Виктор Озеров" && what.includes("отправлена оценка"))),
    "the person does not learn of the lead's send",
  );
});

test("the card of a person without a team carries the reviewer named for them", async (t) => {
  const client = await training(t);
  await client.person.update({ where: { id: WAITING }, data: { teamId: null } });
  const reviewId = await reviewOf(client, WAITING);
  await callerOf(client, ADMIN).assignReviewer(await choiceOf(client, reviewId, ANNA));
  const { view, options } = await personCard(client, ADMIN, WAITING);
  assert.equal(view.team, null);
  assert.equal(view.reviewerId, ANNA);
  assert.ok(options.reviewers.some(({ id, name }) => id === ANNA && name === "Анна Берёзова"));
});

test("the own journal and the own card say nothing of the result or of the looks", async (t) => {
  const client = await training(t);
  await client.person.update({ where: { id: TALKING }, data: { isAdmin: true } });
  const reviewId = await talked(client);
  await ratingsView(client, ADMIN, reviewId);
  await callerOf(client, HOST).issue({ reviewId });
  const own = person(TALKING, { isAdmin: true });
  const spy = watched(client);
  const journal = await myJournal(spy.client, own);
  const { view } = await personCard(spy.client, own, TALKING);
  for (const { what } of [...journal, ...view.journal]) {
    assert.doesNotMatch(what, /выдан итог|просмотр оценок: Игорь|отправлена оценка/u);
  }
  const asked = spy.calls.map(({ model = "", args }) => `${model} ${JSON.stringify(args)}`);
  assert.ok(asked.every((call) => !call.startsWith("IssuedResult")));
  assert.ok(asked.every((call) => !call.startsWith("Rating ") || !call.includes('"ADMIN"')));
  const other = await personCard(client, ADMIN, TALKING);
  assert.ok(other.view.journal.some(({ what }) => what.startsWith("выдан итог")));
});
