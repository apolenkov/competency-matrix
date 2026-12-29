// The check belongs to the period: a person of another team stays with the reviewer, and the screens say so.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { leadPerson, leadTeam } from "../person/lead-view.ts";
import { TRAINING_ADMIN } from "../training/training-people.ts";
import { ADMIN, LEAD, TALKING, training, WAITING } from "./blind.fixtures.ts";

const OTHER = { teamName: "Сервисы", leadName: TRAINING_ADMIN.name };

test("the screens name the tech lead of the team when somebody else checks the person", async (t) => {
  const client = await training(t);
  const rows = await leadTeam(client, LEAD);
  const { people } = await adminSheet(client, ADMIN, "read");
  for (const list of [rows, people]) {
    const leadOf = (id: string) => required(list.find((row) => row.personId === id)).otherLead;
    assert.deepEqual(leadOf(WAITING), OTHER);
    assert.equal(leadOf(TALKING), null, "checked by the lead of the team");
  }
  const one = await leadPerson(client, LEAD, WAITING);
  assert.deepEqual(one.otherLead, OTHER, "the page of the person says it too");
  const own = required(people.find(({ personId }) => personId === LEAD.personId));
  assert.equal(own.otherLead, null, "the lead of a team is always checked by somebody else");
});

test("nothing is said once the lead of the team checks the person", async (t) => {
  const client = await training(t);
  const where = { personId: WAITING, period: { closedAt: null } };
  await client.review.updateMany({ where, data: { reviewerId: ADMIN.personId } });
  const { people } = await adminSheet(client, ADMIN, "read");
  const row = required(people.find(({ personId }) => personId === WAITING));
  assert.deepEqual([row.reviewer?.name, row.otherLead], [TRAINING_ADMIN.name, null]);
});
