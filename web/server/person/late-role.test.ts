// A role named in the middle of a period: whoever has a check keeps its role, whoever has none is assessed at once.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { journalView } from "../admin/journal.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { ADMIN, FILLING, LEAD, person, training } from "../review/blind.fixtures.ts";
import { leadSheet, selfSheet } from "../review/sheets.ts";
import { personView } from "./card-view.ts";

const ROLE = "Каталогизатор";
const EMPTY = "Пустая";

/**
A person added in the middle of the period: a name, and the team of the tech lead.
*/
async function newcomer(client: PrismaClient) {
  const { id: teamId } = await client.team.findFirstOrThrow({ where: { leadId: LEAD.personId } });
  const name = "Новый Человек";
  const api = callerOf(client, ADMIN);
  // The first look at the roles fills them, as the card does before it offers the choice.
  await api.roles();
  await api.createPerson({ name });
  const { id: personId } = await client.person.findFirstOrThrow({ where: { name } });
  return { personId, name, jobTitleId: null, gradeId: null, teamId, manualRole: null };
}

test("a person without a role is assessed in the open period as soon as one is named", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const edit = await newcomer(client);
  const own = person(edit.personId);
  await api.savePerson(edit);
  assert.equal(await selfSheet(client, own), null);
  await api.savePerson({ ...edit, manualRole: ROLE });
  const sheet = required(await selfSheet(client, own));
  assert.ok(!JSON.stringify(sheet).includes(ROLE), "the person is not told the role");
  const { reviewId, skills } = sheet;
  await callerOf(client, own).saveOwn({
    expected: "initial",
    requestId: crypto.randomUUID(),
    reviewId,
    ratings: [{ skillId: required(skills[0]).id, value: 2 }],
  });
  const lead = await leadSheet(client, LEAD, reviewId);
  assert.equal(lead.personName, edit.name);
  assert.ok(!JSON.stringify(lead).includes(ROLE), "nor is the tech lead");
  const started = await personView(client, ADMIN, edit.personId);
  assert.deepEqual([started.role, started.reviewId], [ROLE, reviewId]);
  // From here on the person is like everybody else: another role waits for the next period.
  await api.savePerson({ ...edit, manualRole: "Библиотекарь" });
  const view = await personView(client, ADMIN, edit.personId);
  assert.deepEqual([view.role, view.manualRole], [ROLE, "Библиотекарь"]);
  assert.equal(await client.review.count({ where: { personId: edit.personId } }), 1);
});

test("a role left without a check by an earlier version starts it at the next save", async (t) => {
  const client = await training(t);
  const edit = { ...(await newcomer(client)), manualRole: ROLE };
  const { personId, teamId, name } = edit;
  await client.person.update({ where: { id: personId }, data: { manualRole: ROLE, teamId } });
  await callerOf(client, ADMIN).savePerson(edit);
  assert.notEqual(await selfSheet(client, person(personId)), null);
  // Nothing in the fields has changed, so both journals name the person.
  const { rows } = await journalView(client, ADMIN, { personId });
  assert.deepEqual(
    rows.map(({ what }) => what),
    [`изменён человек: ${name}`, `изменён человек: ${name}, новый человек`],
  );
  const { journal } = await personView(client, ADMIN, personId);
  assert.deepEqual(
    journal.map(({ what }) => what),
    rows.map(({ what }) => what),
  );
});

test("a role that asks for nothing in the open period waits for the next one", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const edit = await newcomer(client);
  await api.createRole({ name: EMPTY });
  await api.savePerson({ ...edit, manualRole: EMPTY });
  assert.equal(await client.review.count({ where: { personId: edit.personId } }), 0);
});

test("another role of a person with a check leaves the open period as it is", async (t) => {
  const client = await training(t);
  const before = await client.review.findMany({ where: { personId: FILLING } });
  const { name, teamId } = await client.person.findUniqueOrThrow({ where: { id: FILLING } });
  await callerOf(client, ADMIN).roles();
  const rest = { jobTitleId: null, gradeId: null, manualRole: "Хранитель" };
  await callerOf(client, ADMIN).savePerson({ personId: FILLING, name, teamId, ...rest });
  assert.deepEqual(await client.review.findMany({ where: { personId: FILLING } }), before);
});

test("without an open period the named role waits for its opening", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const edit = await newcomer(client);
  const { id: periodId } = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  await api.closePeriod({ periodId });
  await api.savePerson({ ...edit, manualRole: ROLE });
  assert.equal(await client.review.count({ where: { personId: edit.personId } }), 0);
});
