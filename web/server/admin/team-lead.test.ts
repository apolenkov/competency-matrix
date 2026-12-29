// The tech lead stands in the team they lead, and no way of changing teams gives an administrator another one.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { type Api, callerOf } from "../api/caller.fixtures.ts";
import { ADMIN, LEAD, person, refusal, TALKING, training } from "../review/blind.fixtures.ts";

const ANNA = "anna-berezova";
const MARIA = "maria-snegova";
const FREE = "pavel-roshchin";
const NEW_TEAM = "Ядро";
const OWN_CHECK =
  "Проверяющий здесь вы или оценивают вас. Такое меняет другой администратор: никто не назначает проверку себе";
const LEADS_ANOTHER = "Этот человек ведёт другую команду: сначала смените в ней лида";
const OWN_ROLE = "Свою роль назначает другой администратор";

async function teamOf(client: PrismaClient, personId: string): Promise<string | null> {
  const { teamId } = await client.person.findUniqueOrThrow({ where: { id: personId } });
  return teamId;
}

async function assessedAdmin(client: PrismaClient): Promise<Api> {
  await client.person.update({ where: { id: TALKING }, data: { isAdmin: true } });
  return callerOf(client, person(TALKING, { isAdmin: true }));
}

test("the named tech lead joins the team, and the new one joins it too", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.saveTeam({ name: NEW_TEAM, leadId: ANNA, memberIds: [] });
  const { id: teamId } = await client.team.findFirstOrThrow({ where: { name: NEW_TEAM } });
  assert.equal(await teamOf(client, ANNA), teamId);
  await api.saveTeam({
    teamId,
    previousMembers: [ANNA],
    name: NEW_TEAM,
    leadId: FREE,
    memberIds: [ANNA],
  });
  assert.deepEqual([await teamOf(client, ANNA), await teamOf(client, FREE)], [teamId, teamId]);
  // Without the lead in the list of people they stay all the same.
  await api.saveTeam({
    teamId,
    previousMembers: [ANNA, FREE],
    name: NEW_TEAM,
    leadId: FREE,
    memberIds: [],
  });
  assert.deepEqual([await teamOf(client, ANNA), await teamOf(client, FREE)], [null, teamId]);
});

test("whoever leads a team is not taken into another one", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const before = await teamOf(client, LEAD.personId);
  const asLead = api.saveTeam({ name: NEW_TEAM, leadId: LEAD.personId, memberIds: [] });
  assert.equal(await refusal(asLead), LEADS_ANOTHER);
  const asMember = api.saveTeam({ name: NEW_TEAM, leadId: null, memberIds: [LEAD.personId] });
  assert.equal(await refusal(asMember), LEADS_ANOTHER);
  assert.equal(await teamOf(client, LEAD.personId), before);
});

test("an administrator does not leave their tech lead by the card or by deleting the team", async (t) => {
  const client = await training(t);
  const api = await assessedAdmin(client);
  const teamId = required(await teamOf(client, TALKING));
  // Another reviewer is named, so the check itself would not follow the team.
  await client.review.updateMany({ where: { personId: TALKING }, data: { reviewerId: MARIA } });
  const { name } = await client.person.findUniqueOrThrow({ where: { id: TALKING } });
  const own = { personId: TALKING, name, jobTitleId: null, gradeId: null, manualRole: null };
  const other = await client.team.create({ data: { name: NEW_TEAM, leadId: null } });
  for (const next of [null, other.id]) {
    assert.equal(await refusal(api.savePerson({ ...own, teamId: next })), OWN_CHECK);
  }
  assert.equal(await refusal(api.deleteTeam({ teamId })), OWN_CHECK);
  assert.equal(await teamOf(client, TALKING), teamId);
  await api.savePerson({ ...own, name: "Игорь Лугов-младший", teamId });
  // Another administrator may do it, and the returned team is not a way round either.
  await callerOf(client, ADMIN).deleteTeam({ teamId });
  const entry = await client.trash.findFirstOrThrow({ where: { refId: teamId } });
  assert.equal(await refusal(api.restore({ trashId: entry.id })), OWN_CHECK);
  await callerOf(client, ADMIN).restore({ trashId: entry.id });
  assert.equal(await teamOf(client, TALKING), teamId);
});

test("nobody names their own role, and the empty field does not wipe the named one", async (t) => {
  const client = await training(t);
  const api = await assessedAdmin(client);
  const [first, second] = await callerOf(client, ADMIN).roles();
  const manualRole = required(first).name;
  await client.person.update({ where: { id: TALKING }, data: { manualRole } });
  const { name, teamId } = await client.person.findUniqueOrThrow({ where: { id: TALKING } });
  const own = { personId: TALKING, name, jobTitleId: null, gradeId: null, teamId };
  const chosen = api.savePerson({ ...own, manualRole: required(second).name });
  assert.equal(await refusal(chosen), OWN_ROLE);
  await api.savePerson({ ...own, manualRole: null });
  const saved = await client.person.findUniqueOrThrow({ where: { id: TALKING } });
  assert.equal(saved.manualRole, manualRole);
});
