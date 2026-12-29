// Role by screen: what each "may not" of the table of rights gives on the server, for the pages and for the calls.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { roleList, roleView } from "../admin/catalog-views.ts";
import { dictionaries } from "../admin/dictionary-views.ts";
import { journalView } from "../admin/journal.ts";
import { rateOffer } from "../admin/rate-offer.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { teamCard, teamsOverview } from "../admin/teams.ts";
import { trashList } from "../admin/trash-list.ts";
import type { SignedIn } from "../auth/session.ts";
import { peopleList } from "../people-list/people-list.ts";
import { adminSheetForPerson } from "../person/admin-sheet.ts";
import { personCard } from "../person/card-view.ts";
import { leadPerson, leadTeam } from "../person/lead-view.ts";
import { myCard, myJournal } from "../person/my-card.ts";
import {
  ADMIN,
  FOREIGN,
  LEAD,
  MARK,
  person,
  refusal,
  replaceSide,
  reviewOf,
  shortCourse,
  TALKING,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";
import { groupSheet } from "../review/group-sheet.ts";
import { resultSheet } from "../review/result-sheet.ts";
import { leadSheet, selfSheet } from "../review/sheets.ts";
import { talkSheet } from "../review/talk-sheet.ts";
import { callerOf } from "./caller.fixtures.ts";

const NOT_ADMIN = "Это доступно только администратору";
/**
Nobody checks this one.
*/
const STRANGER = "pavel-roshchin";
const EMPLOYEE = person(TALKING);
const SKILL = "any";

type Calls = Readonly<Record<string, () => Promise<unknown>>>;

/**
What the pages of the seven administrator screens and of the ones behind them read.
*/
function adminPages(client: PrismaClient, viewer: SignedIn, reviewId: string): Calls {
  return {
    "Ход периода": () => adminSheet(client, viewer, "read"),
    Люди: () => peopleList(client, viewer),
    "Карточка человека": () => personCard(client, viewer, TALKING),
    "Оценка администратора": () => adminSheetForPerson(client, viewer, TALKING),
    "Кнопка оценки": () => rateOffer(client, viewer, TALKING),
    Команды: () => teamsOverview(client, viewer),
    Команда: () => teamCard(client, viewer, SKILL),
    "Роли и навыки": () => roleList(client, viewer),
    Роль: () => roleView(client, viewer, SKILL),
    Справочники: () => dictionaries(client, viewer),
    Журнал: () => journalView(client, viewer, {}),
    Удалённые: () => trashList(client, viewer),
    Анализ: () => adminSheet(client, viewer, "read"),
    "Сравнение оценок": () => ratingsView(client, viewer, reviewId),
  };
}

/**
What only the host of the talk does and reads.
*/
function hostCalls(client: PrismaClient, viewer: SignedIn, reviewId: string): Calls {
  const api = callerOf(client, viewer);
  const reason = "Да";
  return {
    talkSheet: () => talkSheet(client, viewer, reviewId),
    resultSheet: () => resultSheet(client, viewer, reviewId),
    openTalk: () => api.openTalk({ reviewId }),
    saveAgreement: () => api.saveAgreement({ reviewId, agreement: reason }),
    requestCorrection: () => api.requestCorrection({ reviewId, skillId: SKILL, reason }),
    issue: () => api.issue({ reviewId }),
    answer: () => api.answer({ reviewId, requestId: SKILL, isAccepted: true, reply: reason }),
  };
}

/**
What only the tech lead of this very person does and reads.
*/
function leadCalls(
  client: PrismaClient,
  viewer: SignedIn,
  { personId, reviewId }: { readonly personId: string; readonly reviewId: string },
): Calls {
  const api = callerOf(client, viewer);
  return {
    leadPerson: () => leadPerson(client, viewer, personId),
    leadSheet: () => leadSheet(client, viewer, reviewId),
    correct: () => api.correct({ reviewId, skillId: SKILL, value: 1, reason: "Да" }),
  };
}

/**
Writing a rating of a person who is not theirs.
*/
function ratingCalls(client: PrismaClient, viewer: SignedIn, reviewId: string): Calls {
  const api = callerOf(client, viewer);
  return {
    save: () => api.save({ reviewId, ratings: [{ skillId: SKILL, value: 1 }] }),
    send: () => api.send({ reviewId, skillIds: [] }),
    recall: () => api.recall({ reviewId }),
    takePrevious: () =>
      api.fillPrevious({ reviewId, expected: "initial", requestId: crypto.randomUUID() }),
    saveOwn: () =>
      api.saveOwn({
        reviewId,
        expected: "initial",
        requestId: randomUUID(),
        ratings: [{ skillId: SKILL, value: 1 }],
      }),
    fillPrevious: () =>
      api.fillPrevious({ reviewId, expected: "initial", requestId: randomUUID() }),
    compareOwn: () => api.compareOwn({ reviewId, expected: "initial", revisionId: "older" }),
    restoreOwn: () =>
      api.restoreOwn({
        reviewId,
        expected: "initial",
        revisionId: "older",
        requestId: randomUUID(),
        confirmed: true,
      }),
  };
}

async function allRefuse(calls: Calls, words: string): Promise<void> {
  for (const [name, call] of Object.entries(calls))
    assert.equal(await refusal(call()), words, name);
}

test("the pages of the administrator are closed to a tech lead and an employee", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  for (const viewer of [LEAD, EMPLOYEE]) {
    await allRefuse(adminPages(client, viewer, reviewId), NOT_ADMIN);
    await allRefuse(hostCalls(client, viewer, reviewId), FOREIGN);
  }
});

test("an employee opens neither the screens of the tech lead nor anybody else's rating", async (t) => {
  const client = await training(t);
  const own = await reviewOf(client, TALKING);
  const other = await reviewOf(client, WAITING);
  assert.deepEqual(await leadTeam(client, EMPLOYEE), []);
  assert.equal(await groupSheet(client, EMPLOYEE), null);
  await allRefuse(leadCalls(client, EMPLOYEE, { personId: TALKING, reviewId: own }), FOREIGN);
  await allRefuse(leadCalls(client, EMPLOYEE, { personId: WAITING, reviewId: other }), FOREIGN);
  await allRefuse(ratingCalls(client, EMPLOYEE, other), FOREIGN);
});

test("a tech lead opens and rates only the people they check", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, STRANGER);
  await allRefuse(leadCalls(client, LEAD, { personId: STRANGER, reviewId }), FOREIGN);
  await allRefuse(ratingCalls(client, LEAD, reviewId), FOREIGN);
  const rows = await leadTeam(client, LEAD);
  assert.ok(rows.length > 0 && rows.every(({ personId }) => personId !== STRANGER));
});

test("a tech lead writes nothing into the self-rating and does not ask for the employee", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, WAITING);
  const api = callerOf(client, LEAD);
  const attempt = api.fillPrevious({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
  });
  assert.equal(await refusal(attempt), FOREIGN);
  assert.equal(await refusal(api.ask({ reviewId, skillId: SKILL, example: "Да" })), FOREIGN);
});

test("an employee reads the job and the HR grade, and no role, level or mark of the lead", async (t) => {
  const client = await training(t);
  const jobTitle = await client.jobTitle.create({ data: { name: "Инженер-проба", position: 1 } });
  const grade = await client.grade.create({ data: { name: "Грейд-проба", position: 1 } });
  const manualRole = "Роль-проба";
  await client.person.update({
    where: { id: TALKING },
    data: {
      jobTitleId: jobTitle.id,
      gradeId: grade.id,
      manualRole,
      assignedLevel: "Уровень-проба",
    },
  });
  const reviewId = await reviewOf(client, TALKING);
  await replaceSide(client, reviewId, "LEAD");
  const card = await myCard(client, EMPLOYEE);
  assert.deepEqual([card.jobTitle, card.grade], ["Инженер-проба", "Грейд-проба"]);
  assert.deepEqual(
    new Set(Object.keys(card)),
    new Set(["name", "email", "team", "lead", "jobTitle", "grade"]),
  );
  const sheet = required((await selfSheet(client, EMPLOYEE)) ?? undefined);
  assert.equal("roleName" in sheet, false);
  const answers = JSON.stringify([card, sheet, await myJournal(client, EMPLOYEE)]);
  for (const hidden of [manualRole, "Уровень-проба", MARK, "отправлена оценка", '"lead":3']) {
    assert.ok(!answers.includes(hidden), hidden);
  }
});

test("nothing a tech lead receives speaks of the self-rating, the grade or the comparison", async (t) => {
  const client = await training(t);
  const { reviewId } = await shortCourse(client);
  const grade = await client.grade.create({ data: { name: "Грейд-проба", position: 1 } });
  await client.person.update({ where: { id: WAITING }, data: { gradeId: grade.id } });
  const answers = async (): Promise<string> =>
    JSON.stringify([
      await leadTeam(client, LEAD),
      await leadPerson(client, LEAD, WAITING),
      await leadSheet(client, LEAD, reviewId),
      await groupSheet(client, LEAD),
    ]);
  const before = await answers();
  const roles = await client.review.findMany({ select: { role: true }, distinct: ["role"] });
  // A public topic can have the same name as a role. Compare the full payload below.
  for (const { role } of roles) {
    const outsideTopics = before.replaceAll(`"topic":${JSON.stringify(role)}`, "");
    assert.ok(!outsideTopics.includes(role), role);
  }
  assert.doesNotMatch(
    before,
    /roleName|Самооценка|Грейд-проба|"(?:role|self|selfNote|level|score|points)":/u,
  );
  await replaceSide(client, reviewId, "SELF");
  assert.equal(await answers(), before);
  await client.rating.deleteMany({ where: { reviewId, side: "SELF" } });
  assert.equal(await answers(), before);
});

test("an administrator gives neither rights, nor a rating, nor a result to themselves", async (t) => {
  const client = await training(t);
  await client.person.update({ where: { id: TALKING }, data: { isAdmin: true } });
  const viewer = person(TALKING, { isAdmin: true });
  const reviewId = await reviewOf(client, TALKING);
  const api = callerOf(client, viewer);
  await allRefuse(hostCalls(client, viewer, reviewId), FOREIGN);
  const own: Calls = {
    adminSheetOf: () => api.adminSheetOf({ personId: TALKING }),
    adminSave: () => api.adminSave({ reviewId, ratings: [{ skillId: SKILL, value: 3 }] }),
    adminSend: () => api.adminSend({ reviewId, skillIds: [SKILL] }),
    ratingsView: () => ratingsView(client, viewer, reviewId),
  };
  await allRefuse(own, FOREIGN);
  assert.equal(await rateOffer(client, viewer, TALKING), null);
  const rights = api.setAdmin({ personId: TALKING, isAdmin: false, changesSeen: 0 });
  assert.equal(await refusal(rights), "Свои права администратора изменить нельзя");
  assert.equal(await refusal(api.deletePerson({ personId: TALKING })), "Себя удалить нельзя");
  const { people } = await adminSheet(client, viewer, "read");
  const row = required(people.find(({ personId }) => personId === TALKING));
  assert.deepEqual(
    [row.roleName, row.points, row.level, row.assignedLevel],
    ["", null, null, null],
  );
  const { people: seen } = await adminSheet(client, ADMIN, "read");
  assert.notEqual(seen.find(({ personId }) => personId === TALKING)?.roleName, "");
});
