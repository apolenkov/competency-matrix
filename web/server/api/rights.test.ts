// Every procedure of the administrator refuses everybody else; the mark of the administrator stays unseen.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { journalEntries } from "../admin/journal.ts";
import {
  ADMIN,
  LEAD,
  person,
  refusal,
  reviewOf,
  TALKING,
  training,
} from "../review/blind.fixtures.ts";
import { leadSheet, selfSheet } from "../review/sheets.ts";
import { callerOf } from "./caller.fixtures.ts";
import { appRouter } from "./router.ts";
import { talkProcedures } from "./talk-procedures.ts";

const NOT_ADMIN = "Это доступно только администратору";
/**
Ratings and talks have their own rules and tests; the rest answer by who the person is to the caller.
*/
const BY_RELATION = new Set([
  "save",
  "send",
  "recall",
  "takePrevious",
  "saveOwn",
  "fillPrevious",
  "compareOwn",
  "restoreOwn",
  "myCard",
  "myJournal",
  "leadPerson",
  "addOwnSkill",
  "editOwnSkill",
  "removeOwnSkill",
  "restoreOwnSkill",
]);

const ID = "any";
/**
A word that only the administrator's own ratings can carry; it must never reach another screen.
*/
const ADMIN_MARK = "ADMIN-ONLY-9c1d";

function hasAdminMark(answers: unknown): boolean {
  return JSON.stringify(answers).includes(ADMIN_MARK);
}
const entry = { kind: "job", id: ID } as const;
const card = { name: "x", jobTitleId: null, gradeId: null, teamId: null, manualRole: null };

/**
One valid input for each procedure; the rights are checked before anything is looked up.
*/
function callsOf(api: ReturnType<typeof callerOf>): Record<string, () => Promise<unknown>> {
  return {
    assignReviewer: () => api.assignReviewer({ reviewId: ID, reviewerId: ID, reviewerWas: null }),
    setAdmin: () => api.setAdmin({ personId: ID, isAdmin: true, changesSeen: 0 }),
    openPeriod: () => api.openPeriod(),
    closePeriod: () => api.closePeriod({ periodId: ID }),
    checkpointPeriod: () => api.checkpointPeriod({ periodId: ID }),
    teams: () => api.teams(),
    team: () => api.team({ teamId: ID }),
    saveTeam: () => api.saveTeam({ name: "x", leadId: null, memberIds: [] }),
    movePerson: () => api.movePerson({ personId: ID, teamId: null }),
    deleteTeam: () => api.deleteTeam({ teamId: ID }),
    personView: () => api.personView({ personId: ID }),
    savePerson: () => api.savePerson({ ...card, personId: ID }),
    deletePerson: () => api.deletePerson({ personId: ID }),
    createSignInLink: () => api.createSignInLink({ personId: ID }),
    adminSheetOf: () => api.adminSheetOf({ personId: ID }),
    adminSave: () => api.adminSave({ reviewId: ID, ratings: [{ skillId: ID, value: 1 }] }),
    adminSend: () => api.adminSend({ reviewId: ID, skillIds: [ID] }),
    people: () => api.people(),
    createPerson: () => api.createPerson({ name: "x" }),
    journal: () => api.journal({}),
    trash: () => api.trash(),
    restore: () => api.restore({ trashId: ID }),
    roles: () => api.roles(),
    role: () => api.role({ roleId: ID }),
    createRole: () => api.createRole({ name: "x" }),
    renameRole: () => api.renameRole({ roleId: ID, name: "x" }),
    setRoleMinimum: () => api.setRoleMinimum({ roleId: ID, minimum: "50" }),
    deleteRole: () => api.deleteRole({ roleId: ID }),
    setNeed: () => api.setNeed({ roleId: ID, skillId: ID, need: 1 }),
    setPoints: () => api.setPoints({ roleId: ID, skillId: ID, points: 1 }),
    saveSkill: () => api.saveSkill({ name: "x", about: "", stageId: ID }),
    deleteSkill: () => api.deleteSkill({ skillId: ID }),
    promoteSkill: () =>
      api.promoteSkill({ id: ID, name: "x", about: "", topicId: ID, roleIds: [ID], need: 1 }),
    keepSkillPersonal: () => api.keepSkillPersonal({ id: ID, name: "x", about: "" }),
    dictionaries: () => api.dictionaries(),
    saveEntry: () => api.saveEntry({ kind: "job", name: "x" }),
    moveEntry: () => api.moveEntry({ ...entry, step: 1 }),
    deleteEntry: () => api.deleteEntry(entry),
  };
}

/**
Talks are led by the host and have their own tests.
*/
function isAdminOnly(name: string): boolean {
  return !BY_RELATION.has(name) && !Object.keys(talkProcedures).includes(name);
}

function byName(first: string, second: string): number {
  return first.localeCompare(second);
}

test("every administrator procedure is listed here", async (t) => {
  const client = await training(t);
  const listed = Object.keys(callsOf(callerOf(client, ADMIN))).toSorted(byName);
  const all = Object.keys(appRouter._def.procedures);
  const expected = all.filter((name) => isAdminOnly(name) || listed.includes(name));
  assert.deepEqual(listed, expected.toSorted(byName));
});

test("a tech lead and an employee get nothing from the procedures of the administrator", async (t) => {
  const client = await training(t);
  for (const viewer of [LEAD, person(TALKING)]) {
    const calls = Object.entries(callsOf(callerOf(client, viewer)));
    for (const [name, call] of calls) {
      assert.equal(await refusal(call()), NOT_ADMIN, name);
    }
  }
});

test("the mark of the administrator reaches neither the employee nor the tech lead", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  const before = {
    own: await selfSheet(client, person(TALKING)),
    lead: await leadSheet(client, LEAD, reviewId),
    sheet: await adminSheet(client, ADMIN, "read"),
  };
  const journal = await journalEntries(client, ADMIN, {});
  const skillId = required(before.own?.skills[0]?.id);
  const data = { reviewId, skillId, side: "ADMIN", value: 0, note: ADMIN_MARK } as const;
  await client.rating.create({
    data: { ...data, authorId: ADMIN.personId, sentAt: new Date() },
  });
  assert.deepEqual(await selfSheet(client, person(TALKING)), before.own);
  assert.deepEqual(await leadSheet(client, LEAD, reviewId), before.lead);
  assert.deepEqual(await journalEntries(client, ADMIN, {}), journal);
  // The new screens of the employee and the tech lead carry the same silence.
  const own = callerOf(client, person(TALKING));
  assert.ok(!hasAdminMark(await own.myCard()));
  assert.ok(!hasAdminMark(await own.myJournal()));
  assert.ok(!hasAdminMark(await callerOf(client, LEAD).leadPerson({ personId: TALKING })));
});

test("the employee and lead receive no role match in server responses", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  const own = callerOf(client, person(TALKING));
  const answers = [
    await selfSheet(client, person(TALKING)),
    await leadSheet(client, LEAD, reviewId),
    await own.myCard(),
    await own.myJournal(),
    await callerOf(client, LEAD).leadPerson({ personId: TALKING }),
  ];
  assert.doesNotMatch(JSON.stringify(answers), /"(?:percentage|meetsMinimum|roleScores)"/u);
});
