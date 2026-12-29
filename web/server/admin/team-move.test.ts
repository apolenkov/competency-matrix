// One person changes team by a single action: the team, the open check and the journal agree afterwards.
import assert from "node:assert/strict";
import test from "node:test";

import type { PrismaClient } from "../../generated/client.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { personCard } from "../person/card-view.ts";
import {
  ADMIN,
  choiceOf,
  FILLING,
  LEAD,
  person,
  refusal,
  reviewerOf,
  reviewOf,
  TALKING,
  training,
  watched,
} from "../review/blind.fixtures.ts";
import { leadSheet } from "../review/sheets.ts";

const ANNA = "anna-berezova";
const FREE = "pavel-roshchin";
const NEW_TEAM = "Ядро";
const OWN_CHECK =
  "Проверяющий здесь вы или оценивают вас. Такое меняет другой администратор: никто не назначает проверку себе";
const LEADS_TEAM = "Сначала смените лида";
const NO_PERSON = "Такого человека нет среди действующих";
const NO_TEAM = "Такой команды нет";

/**
An unsent answer of the lead about the one who is still filling.
*/
async function leadDraft(client: PrismaClient) {
  const reviewId = await reviewOf(client, FILLING);
  const data = {
    reviewId,
    authorId: LEAD.personId,
    skillId: "draft",
    side: "LEAD" as const,
    value: 1,
  };
  await client.rating.create({ data });
  return data;
}

async function teamOf(client: PrismaClient, id: string): Promise<string | null> {
  const row = await client.person.findUniqueOrThrow({ where: { id }, select: { teamId: true } });
  return row.teamId;
}

async function teamIdOf(client: PrismaClient, name: string): Promise<string> {
  const { id } = await client.team.findFirstOrThrow({ where: { name }, select: { id: true } });
  return id;
}

/**
A second team led by somebody other than the acting administrator.
*/
async function core(client: PrismaClient): Promise<string> {
  await callerOf(client, ADMIN).saveTeam({ name: NEW_TEAM, leadId: ANNA, memberIds: [] });
  return teamIdOf(client, NEW_TEAM);
}

async function moves(client: PrismaClient, personId: string): Promise<(string | null)[]> {
  const rows = await client.auditEvent.findMany({
    where: { action: "CHANGE_PERSON", targetId: personId },
    orderBy: { at: "asc" },
  });
  return rows.map(({ subject }) => subject);
}

test("a person goes from team to team at once: the check follows and the journal says it", async (t) => {
  const client = await training(t);
  const teamId = await core(client);
  assert.equal(await reviewerOf(client, FILLING), LEAD.personId);
  const others = await client.person.count({ where: { team: { name: "Платформа" } } });
  await callerOf(client, ADMIN).movePerson({ personId: FILLING, teamId });
  assert.equal(await teamOf(client, FILLING), teamId);
  assert.equal(await reviewerOf(client, FILLING), ANNA);
  assert.equal(await client.person.count({ where: { team: { name: "Платформа" } } }), others - 1);
  assert.deepEqual(await moves(client, FILLING), ["команда «Платформа» → «Ядро»"]);
});

test("a person leaves the team and comes back, and the same choice again changes nothing", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const teamId = await teamIdOf(client, "Платформа");
  const data = await leadDraft(client);
  await api.movePerson({ personId: FILLING, teamId: null });
  assert.equal(await reviewerOf(client, FILLING), LEAD.personId);
  assert.equal(await client.rating.count({ where: data }), 1);
  await api.movePerson({ personId: FILLING, teamId: null });
  assert.equal(await teamOf(client, FILLING), null);
  await api.movePerson({ personId: FILLING, teamId });
  await api.movePerson({ personId: FILLING, teamId });
  assert.equal(await teamOf(client, FILLING), teamId);
  assert.equal(await client.rating.count({ where: data }), 1);
  assert.deepEqual(await moves(client, FILLING), [
    "команда «Платформа» → «—»",
    "команда «—» → «Платформа»",
  ]);
});

test("the tech lead leaves the team only after it has another one", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const home = await teamOf(client, LEAD.personId);
  const other = await core(client);
  for (const teamId of [null, other]) {
    const move = api.movePerson({ personId: LEAD.personId, teamId });
    assert.equal(await refusal(move), LEADS_TEAM);
  }
  assert.equal(await teamOf(client, LEAD.personId), home);
  assert.deepEqual(await moves(client, LEAD.personId), []);
  await client.team.updateMany({ where: { leadId: LEAD.personId }, data: { leadId: null } });
  await api.movePerson({ personId: LEAD.personId, teamId: null });
  assert.equal(await teamOf(client, LEAD.personId), null);
});

test("nobody goes to a team that is not there, and a stranger goes nowhere", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const gone = await core(client);
  await api.deleteTeam({ teamId: gone });
  for (const teamId of [gone, "there-is-none"]) {
    assert.equal(await refusal(api.movePerson({ personId: FREE, teamId })), NO_TEAM);
  }
  assert.equal(await refusal(api.movePerson({ personId: "nobody", teamId: null })), NO_PERSON);
  const teamId = await teamIdOf(client, "Платформа");
  await client.person.update({ where: { id: FREE }, data: { isActive: false } });
  assert.equal(await refusal(api.movePerson({ personId: FREE, teamId })), NO_PERSON);
  assert.equal(await teamOf(client, FREE), null);
});

test("an administrator does not leave their own tech lead, and a refused move leaves no trace", async (t) => {
  const client = await training(t);
  await client.person.update({ where: { id: TALKING }, data: { isAdmin: true } });
  const api = callerOf(client, person(TALKING, { isAdmin: true }));
  const home = await teamOf(client, TALKING);
  const teamId = await core(client);
  for (const next of [null, teamId]) {
    assert.equal(await refusal(api.movePerson({ personId: TALKING, teamId: next })), OWN_CHECK);
  }
  assert.equal(await teamOf(client, TALKING), home);
  assert.deepEqual(await moves(client, TALKING), []);
});

test("a new person stands in the named team at once, and a wrong team creates nobody", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const teamId = await teamIdOf(client, "Платформа");
  const { personId } = await api.createPerson({ name: "Новый Человек", teamId });
  assert.equal(await teamOf(client, personId), teamId);
  assert.deepEqual(await moves(client, personId), ["новый человек, команда «Платформа»"]);
  const people = await client.person.count();
  const wrong = api.createPerson({ name: "Никто", teamId: "there-is-none" });
  assert.equal(await refusal(wrong), NO_TEAM);
  assert.equal(await client.person.count(), people);
});

test("team locks start with the period before taking the team", async (t) => {
  const client = await training(t);
  const spy = watched(client);
  await callerOf(spy.client, ADMIN).movePerson({ personId: FILLING, teamId: null });
  const locks = spy.calls
    .filter(({ operation }) => operation === "$executeRaw")
    .map(({ args }) => JSON.stringify(args));
  assert.match(locks[0] ?? "", /LOCK TABLE.*Period/u);
  assert.match(locks[1] ?? "", /LOCK TABLE.*Team/u);
});

test("a stale rename cannot undo another administrator's move", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const teamId = await core(client);
  await api.movePerson({ personId: FILLING, teamId });
  const draft = { teamId, name: "Новое", leadId: ANNA, memberIds: [ANNA], previousMembers: [ANNA] };
  assert.match(await refusal(api.saveTeam(draft)), /обновите страницу/u);
  assert.equal(await teamOf(client, FILLING), teamId);
});

test("after an interim vacancy a default check follows the next lead", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const teamId = await core(client);
  await api.movePerson({ personId: FILLING, teamId });
  const memberIds = [ANNA, FILLING];
  const draft = { teamId, name: NEW_TEAM, memberIds, previousMembers: memberIds };
  await api.saveTeam({ ...draft, leadId: null });
  await api.saveTeam({ ...draft, leadId: FREE });
  assert.equal(await reviewerOf(client, FILLING), FREE);
});

test("one event describes both the team and the reviewer", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const teamId = await core(client);
  const before = await client.auditEvent.count();
  await api.movePerson({ personId: FILLING, teamId });
  assert.equal(await client.auditEvent.count(), before + 1);
  const lines = await api.journal({ action: "изменён человек" });
  const { view } = await personCard(client, ADMIN, FILLING);
  const change = "команда «Платформа» → «Ядро», проверяющий Виктор Озеров → Анна Берёзова";
  for (const journal of [lines, view.journal]) {
    assert.equal(journal.filter(({ what }) => what.includes(change)).length, 1);
  }
});

test("only a move into the acting lead’s team asks for another administrator", async (t) => {
  const client = await training(t);
  await client.person.update({ where: { id: LEAD.personId }, data: { isAdmin: true } });
  const api = callerOf(client, { ...LEAD, isAdmin: true });
  const teamId = await teamIdOf(client, "Платформа");
  const other = await core(client);
  await callerOf(client, ADMIN).movePerson({ personId: FILLING, teamId: other });
  assert.equal(
    await refusal(api.movePerson({ personId: FILLING, teamId })),
    "Вы лид этой команды. Перевести человека к вам может другой администратор",
  );
  assert.equal(await teamOf(client, FILLING), other);
  assert.equal(await refusal(api.movePerson({ personId: TALKING, teamId: other })), OWN_CHECK);
});

test("a vacancy preserves drafts and a recorded reader can return before a different lead takes over", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const teamId = await core(client);
  await api.movePerson({ personId: FILLING, teamId });
  const reviewId = await reviewOf(client, FILLING);
  const memberIds = [ANNA, FILLING];
  const team = { teamId, name: NEW_TEAM, memberIds, previousMembers: memberIds };
  const where = { reviewId, side: "LEAD" as const, sentAt: null };
  const sheet = (id: string) => leadSheet(client, person(id, { isReviewer: true }), reviewId);
  const initial = await sheet(ANNA);
  const [skill] = initial.skills;
  assert.ok(skill);
  await client.rating.create({ data: { ...where, authorId: ANNA, skillId: skill.id, value: 2 } });
  await client.selfRead.create({ data: { reviewId, readerId: ANNA } });
  const drafts = await client.rating.findMany({ where });
  for (const leadId of [null, ANNA, null]) {
    await api.saveTeam({ ...team, leadId });
    assert.equal(await reviewerOf(client, FILLING), ANNA);
    assert.deepEqual(await client.rating.findMany({ where }), drafts);
    const current = await sheet(ANNA);
    assert.equal(current.skills[0]?.value, 2);
  }
  await api.saveTeam({ ...team, leadId: FREE });
  assert.equal(await reviewerOf(client, FILLING), FREE);
  // Kept for their author; the new lead does not meet them.
  assert.deepEqual(await client.rating.findMany({ where }), drafts);
  const next = await sheet(FREE);
  assert.equal(next.skills[0]?.value, null);
});

test("a separate assignment survives a vacancy even when the named reviewer becomes team lead", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const reviewId = await reviewOf(client, FILLING);
  await api.assignReviewer(await choiceOf(client, reviewId, ANNA));
  const teamId = await core(client);
  await api.movePerson({ personId: FILLING, teamId });
  await api.movePerson({ personId: FILLING, teamId: null });
  await api.movePerson({ personId: FILLING, teamId: await teamIdOf(client, "Платформа") });
  assert.equal(await reviewerOf(client, FILLING), ANNA);
});

test("a lead keeps the previous period's reviewer and drafts on rename", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const previous = await reviewOf(client, LEAD.personId);
  await client.review.update({ where: { id: previous }, data: { isNamed: false } });
  const period = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  await api.closePeriod({ periodId: period.id });
  await api.openPeriod();
  const leadId = LEAD.personId;
  const teamId = await teamIdOf(client, "Платформа");
  const members = await client.person.findMany({ where: { teamId } });
  const memberIds = members.map(({ id }) => id);
  const reviewId = await reviewOf(client, leadId);
  assert.equal(await reviewerOf(client, leadId), ADMIN.personId);
  const data = {
    reviewId,
    authorId: ADMIN.personId,
    skillId: "draft",
    side: "LEAD" as const,
    value: 1,
  };
  await client.rating.create({ data });
  await client.person.update({ where: { id: ANNA }, data: { isAdmin: true } });
  const other = callerOf(client, person(ANNA, { isAdmin: true }));
  await other.saveTeam({ teamId, name: "Новое", memberIds, previousMembers: memberIds, leadId });
  await api.saveTeam({ teamId, name: "Ещё одно", memberIds, previousMembers: memberIds, leadId });
  assert.equal(await reviewerOf(client, leadId), ADMIN.personId);
  assert.equal(await client.rating.count({ where: data }), 1);
});

test("returning a check to the current lead follows the next team under ordered locks", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const reviewId = await reviewOf(client, FILLING);
  await api.assignReviewer(await choiceOf(client, reviewId, ANNA));
  const spy = watched(client);
  await callerOf(spy.client, ADMIN).assignReviewer(await choiceOf(client, reviewId, LEAD.personId));
  const locks = spy.calls
    .filter(({ operation }) => operation === "$executeRaw" || operation === "$queryRaw")
    .map(({ args }) => JSON.stringify(args));
  assert.match(locks[0] ?? "", /LOCK TABLE.*Period/u);
  assert.match(locks[1] ?? "", /LOCK TABLE.*Team/u);
  assert.match(locks[2] ?? "", /FOR UPDATE OF.*Review/u);
  await api.movePerson({ personId: FILLING, teamId: await core(client) });
  assert.equal(await reviewerOf(client, FILLING), ANNA);
});

test("a named reviewer carried into a new period keeps the drafts on joining a team", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.assignReviewer(await choiceOf(client, await reviewOf(client, FREE), ANNA));
  const period = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  await api.closePeriod({ periodId: period.id });
  await api.openPeriod();
  const reviewId = await reviewOf(client, FREE);
  const data = { reviewId, authorId: ANNA, skillId: "draft", side: "LEAD" as const, value: 2 };
  await client.rating.create({ data });
  await api.movePerson({ personId: FREE, teamId: await teamIdOf(client, "Платформа") });
  assert.equal(await reviewerOf(client, FREE), ANNA);
  assert.equal(await client.rating.count({ where: data }), 1);
});

for (const via of ["movePerson", "saveTeam"]) {
  test(`a transfer into another team without a lead revokes the former lead via ${via}`, async (t) => {
    const client = await training(t);
    const api = callerOf(client, ADMIN);
    const data = await leadDraft(client);
    const team = { name: NEW_TEAM, leadId: null };
    if (via === "movePerson") {
      await api.saveTeam({ ...team, memberIds: [] });
      await api.movePerson({ personId: FILLING, teamId: await teamIdOf(client, NEW_TEAM) });
    } else {
      await api.saveTeam({ ...team, memberIds: [FILLING] });
    }
    assert.equal(await reviewerOf(client, FILLING), null);
    assert.equal(await client.rating.count({ where: data }), 1);
    assert.equal(
      await refusal(leadSheet(client, LEAD, data.reviewId)),
      "Такой оценки нет или она вам не видна",
    );
  });
}

test("selecting the same reviewer as current team lead restores the default without losing drafts", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const reviewId = await reviewOf(client, FILLING);
  await api.assignReviewer(await choiceOf(client, reviewId, ANNA));
  await api.movePerson({ personId: FILLING, teamId: await core(client) });
  const data = { reviewId, authorId: ANNA, skillId: "draft", side: "LEAD" as const, value: 1 };
  await client.rating.create({ data });
  await api.assignReviewer(await choiceOf(client, reviewId, ANNA));
  assert.equal(await client.rating.count({ where: data }), 1);
  await api.movePerson({ personId: FILLING, teamId: await teamIdOf(client, "Платформа") });
  assert.equal(await reviewerOf(client, FILLING), LEAD.personId);
});

test("joining a team without a lead removes even a separate previous reviewer", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const reviewId = await reviewOf(client, FILLING);
  await api.assignReviewer(await choiceOf(client, reviewId, ANNA));
  await api.saveTeam({ name: NEW_TEAM, leadId: null, memberIds: [FILLING] });
  assert.equal(await reviewerOf(client, FILLING), null);
});

test("a lead renames the team while the former lead finishes a started check", async (t) => {
  const client = await training(t);
  const teamId = await teamIdOf(client, "Платформа");
  const members = await client.person.findMany({ where: { teamId } });
  const memberIds = [...new Set([...members.map(({ id }) => id), ANNA])];
  const team = { teamId, memberIds, leadId: ANNA };
  const reviewId = await reviewOf(client, TALKING);
  await client.review.update({ where: { id: reviewId }, data: { talkOpenedAt: new Date() } });
  const before = members.map(({ id }) => id);
  await client.person.update({ where: { id: ANNA }, data: { isAdmin: true } });
  await callerOf(client, ADMIN).saveTeam({ ...team, name: "Платформа", previousMembers: before });
  assert.equal(await reviewerOf(client, TALKING), LEAD.personId);
  const lead = callerOf(client, person(ANNA, { isAdmin: true }));
  await lead.saveTeam({ ...team, name: "Новое", previousMembers: memberIds });
  assert.equal(await teamIdOf(client, "Новое"), teamId);
  assert.equal(await reviewerOf(client, TALKING), LEAD.personId);
});

test("a former lead renames the team left without a lead and keeps the checks", async (t) => {
  const client = await training(t);
  const teamId = await teamIdOf(client, "Платформа");
  const members = await client.person.findMany({ where: { teamId } });
  const memberIds = members.map(({ id }) => id);
  const team = { teamId, memberIds, previousMembers: memberIds, leadId: null };
  await client.person.update({ where: { id: LEAD.personId }, data: { isAdmin: true } });
  await callerOf(client, ADMIN).saveTeam({ ...team, name: "Платформа" });
  const former = callerOf(client, person(LEAD.personId, { isAdmin: true }));
  await former.saveTeam({ ...team, name: "Новое" });
  assert.equal(await teamIdOf(client, "Новое"), teamId);
  assert.equal(await reviewerOf(client, FILLING), LEAD.personId);
});
