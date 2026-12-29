// The screens of the teams: the list, the card of a team, the rights and deletion with its thirty days.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { ADMIN, LEAD, person, refusal, TALKING, training } from "../review/blind.fixtures.ts";
import { journalEntries } from "./journal.ts";
import { teamCard, teamList, teamsOverview } from "./teams.ts";

const PLATFORM = "Платформа";
const NOT_ADMIN = "Это доступно только администратору";
const GONE = "Такой команды нет";
const NO_NAME = "Назовите команду";
const TAKEN = "Команда с таким названием уже есть";
const OWN_TEAM = "Вы лид этой команды. Перевести человека к вам может другой администратор";
const NOWHERE = "there-is-no-such-team";

type Client = Awaited<ReturnType<typeof training>>;

async function platformTeamId(client: Client): Promise<string> {
  const team = await client.team.findFirst({ where: { name: PLATFORM }, select: { id: true } });
  return required(team?.id);
}

async function memberIdsOf(client: Client, teamId: string): Promise<string[]> {
  const rows = await client.person.findMany({ where: { teamId }, select: { id: true } });
  return rows.map(({ id }) => id).toSorted((a, b) => a.localeCompare(b));
}

async function openChecks(client: Client, memberIds: readonly string[]) {
  return client.review.findMany({
    where: { personId: { in: [...memberIds] }, period: { closedAt: null } },
    select: { personId: true, reviewerId: true },
    orderBy: { personId: "asc" },
  });
}

test("the list shows the lead, the people and how many of them are assessed", async (t) => {
  const client = await training(t);
  const rows = await teamList(client, ADMIN);
  assert.deepEqual(
    rows.map(({ name, leadName, members, assessed }) => [name, leadName, members, assessed]),
    [
      ["Платформа", "Виктор Озеров", 5, 3],
      ["Сервисы", "Нина Полевая", 2, 0],
    ],
  );
});

test("the card puts the lead first and tells the state of each", async (t) => {
  const client = await training(t);
  const view = await teamCard(client, ADMIN, await platformTeamId(client));
  assert.ok(view.members[0]?.isLead);
  assert.deepEqual(
    view.members.map(({ name, state, isLead }) => [name, state, isLead]),
    [
      ["Виктор Озеров", "hidden", true],
      ["Анна Берёзова", "rated", false],
      ["Денис Полянский", "none", false],
      ["Игорь Лугов", "rated", false],
      ["Мария Снегова", "rated", false],
    ],
  );
});

test("the screen holds every team as its card does, the free people and who could lead", async (t) => {
  const client = await training(t);
  const { teams, free, leads } = await teamsOverview(client, ADMIN);
  assert.deepEqual(
    teams.map(({ name }) => name),
    ["Платформа", "Сервисы"],
  );
  for (const team of teams) assert.deepEqual(team, await teamCard(client, ADMIN, team.id));
  assert.deepEqual(
    free.map(({ personId, name }) => [personId, name]),
    [["pavel-roshchin", "Павел Рощин"]],
  );
  const shown = [...teams.flatMap(({ members }) => members), ...free];
  assert.equal(shown.find(({ personId }) => personId === ADMIN.personId)?.role, null);
  assert.ok(leads.some(({ name }) => name === "Павел Рощин"));
});

test("the screen closes exactly the moves to the own team that the server refuses", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  // Somebody new has no check yet, so even the lead of the team may take them in.
  await api.createPerson({ name: "Вера Полякова" });
  const { teams, free, closedToOwnTeam } = await teamsOverview(client, ADMIN);
  const own = required(teams.find(({ leadId }) => leadId === ADMIN.personId));
  const others = teams.filter(({ id }) => id !== own.id).flatMap(({ members }) => members);
  const movable = [...others.filter(({ isLead }) => !isLead), ...free].map(
    ({ personId }) => personId,
  );
  const closed = movable.filter((personId) => closedToOwnTeam.includes(personId));
  assert.ok(closed.includes("maria-snegova"));
  assert.equal(movable.length - closed.length, 1);
  for (const personId of movable) {
    const move = api.movePerson({ personId, teamId: own.id });
    if (closed.includes(personId)) assert.equal(await refusal(move), OWN_TEAM);
    else await move;
  }
});

test("a deleted team lets its people go and keeps the ratings and the checks", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const teamId = await platformTeamId(client);
  const memberIds = await memberIdsOf(client, teamId);
  const rated = async (): Promise<number> =>
    client.rating.count({ where: { review: { personId: { in: memberIds } } } });
  const checksBefore = await openChecks(client, memberIds);
  const ratingsBefore = await rated();
  await api.deleteTeam({ teamId });
  assert.equal(await client.person.count({ where: { teamId } }), 0);
  assert.equal(await rated(), ratingsBefore);
  assert.deepEqual(await openChecks(client, memberIds), checksBefore);
  const left = await client.team.findUniqueOrThrow({ where: { id: teamId } });
  assert.ok(left.deletedAt !== null);
  const rows = await teamList(client, ADMIN);
  assert.ok(rows.every(({ name }) => name !== PLATFORM));
});

test("the deletion waits in the trash thirty days, is journalled and frees the name", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const teamId = await platformTeamId(client);
  const memberIds = await memberIdsOf(client, teamId);
  await api.deleteTeam({ teamId });
  const trash = await client.trash.findFirstOrThrow({ where: { kind: "team", refId: teamId } });
  assert.equal(trash.name, PLATFORM);
  const data = trash.data as { leadId: string | null; memberIds: string[] };
  assert.equal(data.leadId, LEAD.personId);
  const held = [...data.memberIds].toSorted((a, b) => a.localeCompare(b));
  assert.deepEqual(held, memberIds);
  await api.saveTeam({ name: PLATFORM, leadId: null, memberIds: [] });
  const rows = await teamList(client, ADMIN);
  assert.ok(rows.some(({ name }) => name === PLATFORM));
  const journal = await journalEntries(client, ADMIN, {});
  assert.ok(journal.some(({ what }) => what === "удалено: команда «Платформа»"));
});

test("a team without a name, with a twin or without a sign stays on the screen", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const noName = { name: " ".repeat(3), leadId: null, memberIds: [] };
  assert.equal(await refusal(api.saveTeam(noName)), NO_NAME);
  const twin = api.saveTeam({ name: PLATFORM, leadId: null, memberIds: [] });
  assert.equal(await refusal(twin), TAKEN);
  assert.equal(await refusal(api.deleteTeam({ teamId: NOWHERE })), GONE);
  assert.equal(await refusal(teamCard(client, ADMIN, NOWHERE)), GONE);
});

test("an empty id names no team", async (t) => {
  const client = await training(t);
  assert.equal(await refusal(teamCard(client, ADMIN, "")), GONE);
});

test("a tech lead and an employee see neither the teams nor the way to change them", async (t) => {
  const client = await training(t);
  const teamId = await platformTeamId(client);
  for (const viewer of [LEAD, person(TALKING)]) {
    const api = callerOf(client, viewer);
    const calls = [
      () => api.teams(),
      () => api.team({ teamId }),
      () => api.saveTeam({ name: "Тень", leadId: null, memberIds: [] }),
      () => api.deleteTeam({ teamId }),
    ];
    for (const call of calls) {
      assert.equal(await refusal(call()), NOT_ADMIN);
    }
  }
});
