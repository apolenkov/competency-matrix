// What the administrator may change on the card and what the card refuses to do.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  FILLING,
  LEAD,
  person,
  refusal,
  reviewOf,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";
import { activePeople } from "../store/people.ts";
import { TRAINING_LEAD } from "../training/training-people.ts";
import { deletePerson } from "../trash/delete-person.ts";
import { adminSaveRatings } from "./admin-sheet.ts";
import { savePerson } from "./card-view.ts";

const NOT_ADMIN = "Это доступно только администратору";
const NOT_LEAD = "Сначала смените лида";
const GONE = "Такого человека нет";
const FOREIGN = "Такой оценки нет или она вам не видна";

test("the card saves the facts of the person and tells the journal", async (t) => {
  const client = await training(t);
  await savePerson(client, ADMIN, {
    personId: FILLING,
    name: "Денис Полянский-младший",
    jobTitleId: null,
    gradeId: null,
    teamId: null,
    manualRole: null,
  });
  const saved = await client.person.findUniqueOrThrow({ where: { id: FILLING } });
  assert.equal(saved.name, "Денис Полянский-младший");
  const note = await client.auditEvent.findFirst({
    where: { actorId: ADMIN.personId, action: "CHANGE_PERSON", targetId: FILLING },
  });
  assert.ok(required(note?.subject).includes("имя"));
});

test("a team lead leaves the card only after another lead is named", async (t) => {
  const client = await training(t);
  const team = await client.team.findFirstOrThrow({ where: { leadId: TRAINING_LEAD.id } });
  const other = await client.team.findFirstOrThrow({ where: { leadId: ADMIN.personId } });
  assert.equal(
    await refusal(
      savePerson(client, ADMIN, {
        personId: TRAINING_LEAD.id,
        name: "Виктор Озеров",
        jobTitleId: null,
        gradeId: null,
        teamId: other.id,
        manualRole: null,
      }),
    ),
    NOT_LEAD,
  );
  assert.equal(await refusal(deletePerson(client, ADMIN, TRAINING_LEAD.id)), NOT_LEAD);
  assert.notEqual(team.id, "");
});

test("an absent person is named, not edited", async (t) => {
  const client = await training(t);
  assert.equal(
    await refusal(
      savePerson(client, ADMIN, {
        personId: "nobody-here",
        name: "x",
        jobTitleId: null,
        gradeId: null,
        teamId: null,
        manualRole: null,
      }),
    ),
    GONE,
  );
});

test("the person leaves the matrix for thirty days", async (t) => {
  const client = await training(t);
  await deletePerson(client, ADMIN, FILLING);
  const removed = await client.person.findUniqueOrThrow({ where: { id: FILLING } });
  assert.notEqual(removed.deletedAt, null);
  assert.equal(removed.teamId, null);
  const kept = await client.trash.findFirst({ where: { kind: "person", refId: FILLING } });
  assert.notEqual(kept, null);
  const alive = await activePeople(client);
  assert.ok(alive.every(({ id }) => id !== FILLING));
});

test("neither the tech lead nor an employee edits anybody's card", async (t) => {
  const client = await training(t);
  const edit = {
    personId: WAITING,
    name: "x",
    jobTitleId: null,
    gradeId: null,
    teamId: null,
    manualRole: null,
  };
  const employee = person(WAITING);
  assert.equal(await refusal(savePerson(client, LEAD, edit)), NOT_ADMIN);
  assert.equal(await refusal(deletePerson(client, employee, WAITING)), NOT_ADMIN);
});

test("the administrator rates anybody but themselves", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, FILLING);
  const own = await reviewOf(client, TRAINING_LEAD.id);
  const ratings = [{ skillId: "any", value: 1 }] as const;
  const asEmployee = { viewer: person(WAITING), reviewId };
  const asLead = { viewer: LEAD, reviewId };
  const asSelf = { viewer: ADMIN_LEAD, reviewId: own };
  assert.equal(await refusal(adminSaveRatings(client, asEmployee, ratings)), NOT_ADMIN);
  assert.equal(await refusal(adminSaveRatings(client, asLead, ratings)), NOT_ADMIN);
  assert.equal(await refusal(adminSaveRatings(client, asSelf, ratings)), FOREIGN);
});
