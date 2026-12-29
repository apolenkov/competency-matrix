// Removing people and teams: not oneself, not the last administrator, not a team that still
// stands without another lead; and the way back.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { setAdmin } from "../admin/rights.ts";
import { deleteTeam } from "../admin/teams.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { isLinkOpen, writePasswordLink } from "../auth/password-link.ts";
import { startSession } from "../auth/session.fixtures.ts";
import { whoIs } from "../auth/session.ts";
import { ADMIN, person, refusal, training } from "../review/blind.fixtures.ts";
import { lockAdmins } from "../store/people.ts";
import { deletePerson } from "./delete-person.ts";
import { restoreTrash } from "./restore.ts";

const ANNA = "anna-berezova";
const MARIA = "maria-snegova";
const NO_SELF = "Себя удалить нельзя";
const LAST_ADMIN = "Нельзя удалить последнего действующего администратора";
const NOT_LEAD = "Сначала смените лида";
const GONE = "Этого уже нет в удалённых";
const GIVEN = "права администратора «нет» → «да»";
const TAKEN = "права администратора «да» → «нет»";

async function trashOf(client: Awaited<ReturnType<typeof training>>, referenceId: string) {
  return client.trash.findFirstOrThrow({ where: { refId: referenceId } });
}

async function latestJournal(client: Awaited<ReturnType<typeof training>>) {
  return client.auditEvent.findFirstOrThrow({ orderBy: { at: "desc" } });
}

test("nobody removes their own card, and the last working administrator stays", async (t) => {
  const client = await training(t);
  assert.equal(await refusal(deletePerson(client, ADMIN, ADMIN.personId)), NO_SELF);
  await client.person.update({ where: { id: ADMIN.personId }, data: { isAdmin: false } });
  await client.person.update({ where: { id: ANNA }, data: { isAdmin: true } });
  assert.equal(await refusal(deletePerson(client, ADMIN, ANNA)), LAST_ADMIN);
});

test("a team first gets another lead, then its people table lets the person go and come back", async (t) => {
  const client = await training(t);
  const home = await client.team.create({ data: { name: "Родная команда", leadId: null } });
  await client.person.update({ where: { id: ANNA }, data: { teamId: home.id } });
  const led = await client.team.create({ data: { name: "Подсказанная", leadId: ANNA } });
  assert.equal(await refusal(deletePerson(client, ADMIN, ANNA)), NOT_LEAD);
  await client.team.update({ where: { id: led.id }, data: { leadId: MARIA } });
  await deletePerson(client, ADMIN, ANNA);
  const gone = await client.person.findUniqueOrThrow({ where: { id: ANNA } });
  assert.ok(gone.deletedAt !== null, "the person waits in the trash");
  assert.equal(gone.teamId, null);
  const ledAfter = await client.team.findUniqueOrThrow({ where: { id: led.id } });
  assert.equal(ledAfter.leadId, MARIA);
  const entry = await trashOf(client, ANNA);
  assert.equal(entry.kind, "person");
  assert.deepEqual(entry.data, { schemaVersion: 1, teamId: home.id });
  await restoreTrash(client, ADMIN, entry.id);
  const back = await client.person.findUniqueOrThrow({ where: { id: ANNA } });
  assert.equal(back.deletedAt, null);
  assert.equal(back.teamId, home.id);
  assert.equal(await client.trash.count({ where: { refId: ANNA } }), 0);
  const event = await latestJournal(client);
  assert.equal(event.action, "RESTORE_ENTRY");
  assert.ok(event.subject?.includes(gone.name));
});

test("a removed administrator comes back without the rights and the open sessions", async (t) => {
  const client = await training(t);
  await setAdmin(client, ADMIN, { personId: ANNA, isAdmin: true, changesSeen: 0 });
  const session = await startSession(client, ANNA);
  const address = await writePasswordLink(client, ANNA);
  const token = required(address.split("#", 2)[1]);
  assert.ok(await isLinkOpen(client, token));
  await deletePerson(client, ADMIN, ANNA);
  const lines = await client.auditEvent.findMany({
    where: { action: "CHANGE_ACCESS", targetId: ANNA },
    select: { actorId: true, subject: true },
  });
  const actorId = ADMIN.personId;
  assert.deepEqual(new Set(lines.map(({ subject }) => subject)), new Set([GIVEN, TAKEN]));
  assert.equal(await client.auditEvent.count({ where: { action: "DELETE_ENTRY", actorId } }), 1);
  assert.deepEqual(
    lines.map((line) => line.actorId),
    [actorId, actorId],
  );
  const entry = await trashOf(client, ANNA);
  await restoreTrash(client, ADMIN, entry.id);
  const back = await client.person.findUniqueOrThrow({ where: { id: ANNA } });
  assert.deepEqual([back.deletedAt, back.isAdmin], [null, false]);
  assert.equal(await whoIs(client, session), null);
  assert.equal(await isLinkOpen(client, token), false);
  const stale = setAdmin(client, ADMIN, { personId: ANNA, isAdmin: true, changesSeen: 1 });
  assert.match(await refusal(stale), /^Права уже изменил другой администратор/u);
  await setAdmin(client, ADMIN, { personId: ANNA, isAdmin: true, changesSeen: 2 });
  assert.equal(await client.person.count({ where: { id: ANNA, isAdmin: true } }), 1);
});

test("an administrator removed by an earlier version comes back without the rights too", async (t) => {
  const client = await training(t);
  await deletePerson(client, ADMIN, ANNA);
  // An earlier version left the rights, the sessions and the link of a removed administrator as they were.
  await client.person.update({ where: { id: ANNA }, data: { isAdmin: true } });
  const session = await startSession(client, ANNA);
  const address = await writePasswordLink(client, ANNA);
  const token = required(address.split("#", 2)[1]);
  const entry = await trashOf(client, ANNA);
  await restoreTrash(client, ADMIN, entry.id);
  assert.equal(await client.person.count({ where: { id: ANNA, isAdmin: false } }), 1);
  assert.equal(await whoIs(client, session), null);
  assert.equal(await isLinkOpen(client, token), false);
  const rights = await client.auditEvent.findMany({
    where: { action: "CHANGE_ACCESS", targetId: ANNA },
    select: { actorId: true, subject: true },
  });
  assert.deepEqual(rights, [{ actorId: ADMIN.personId, subject: TAKEN }]);
});

test("the removal of an employee writes nothing about rights", async (t) => {
  const client = await training(t);
  await deletePerson(client, ADMIN, MARIA);
  assert.equal(await client.auditEvent.count({ where: { action: "CHANGE_ACCESS" } }), 0);
});

test("a removed team waits and takes its people back", async (t) => {
  const client = await training(t);
  const team = await client.team.create({ data: { name: "Временная команда", leadId: null } });
  await client.person.update({ where: { id: MARIA }, data: { teamId: team.id } });
  await deleteTeam(client, ADMIN, team.id);
  const away = await client.person.findUniqueOrThrow({ where: { id: MARIA } });
  assert.equal(away.teamId, null);
  const entry = await trashOf(client, team.id);
  assert.equal(entry.kind, "team");
  await restoreTrash(client, ADMIN, entry.id);
  const home = await client.person.findUniqueOrThrow({ where: { id: MARIA } });
  assert.equal(home.teamId, team.id);
  const alive = await client.team.findUniqueOrThrow({ where: { id: team.id } });
  assert.equal(alive.deletedAt, null);
});

test("the other kinds go back through the administrator side untouched", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.saveEntry({ kind: "job", name: "Пробная должность" });
  const job = await client.jobTitle.findFirstOrThrow({ where: { name: "Пробная должность" } });
  await api.deleteEntry({ kind: "job", id: job.id });
  const entry = await trashOf(client, job.id);
  await restoreTrash(client, ADMIN, entry.id);
  const back = await client.jobTitle.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(back.deletedAt, null);
  assert.equal(await refusal(restoreTrash(client, ADMIN, entry.id)), GONE);
});

test("a person comes back without a team that was removed meanwhile", async (t) => {
  const client = await training(t);
  const team = await client.team.create({ data: { name: "Ушедшая команда", leadId: null } });
  await client.person.update({ where: { id: ANNA }, data: { teamId: team.id } });
  await deletePerson(client, ADMIN, ANNA);
  await deleteTeam(client, ADMIN, team.id);
  const entry = await trashOf(client, ANNA);
  await restoreTrash(client, ADMIN, entry.id);
  const back = await client.person.findUniqueOrThrow({ where: { id: ANNA } });
  assert.deepEqual([back.deletedAt, back.teamId], [null, null]);
});

test("a team whose name is taken is not brought back, and the refusal says why", async (t) => {
  const client = await training(t);
  const name = "Тёзки";
  const team = await client.team.create({ data: { name, leadId: null } });
  await deleteTeam(client, ADMIN, team.id);
  await client.team.create({ data: { name, leadId: null } });
  const entry = await trashOf(client, team.id);
  assert.equal(
    await refusal(restoreTrash(client, ADMIN, entry.id)),
    "Команда «Тёзки» уже есть. Переименуйте её и верните удалённую ещё раз",
  );
});

test("a returned team takes its tech lead back only when nothing holds them elsewhere", async (t) => {
  const client = await training(t);
  const other = await client.team.create({ data: { name: "Другая", leadId: null } });
  const returned = async (away: () => Promise<unknown>) => {
    const team = await client.team.create({ data: { name: "Временная", leadId: ANNA } });
    await client.person.update({
      where: { id: ANNA },
      data: { teamId: team.id, deletedAt: null },
    });
    await deleteTeam(client, ADMIN, team.id);
    await away();
    const entry = await trashOf(client, team.id);
    await restoreTrash(client, ADMIN, entry.id);
    const { teamId } = await client.person.findUniqueOrThrow({ where: { id: ANNA } });
    const { leadId } = await client.team.update({
      where: { id: team.id },
      data: { name: `Прошлая ${team.id}` },
    });
    await client.team.update({ where: { id: team.id }, data: { leadId: null } });
    return { leadId, isMember: teamId === team.id };
  };
  assert.deepEqual(await returned(() => Promise.resolve()), { leadId: ANNA, isMember: true });
  const moved = () => client.person.update({ where: { id: ANNA }, data: { teamId: other.id } });
  assert.deepEqual(await returned(moved), { leadId: null, isMember: false });
  const removed = () => deletePerson(client, ADMIN, ANNA);
  assert.deepEqual(await returned(removed), { leadId: null, isMember: false });
});

test("two administrators who remove each other leave one working", async (t) => {
  const client = await training(t);
  await client.person.update({ where: { id: ANNA }, data: { isAdmin: true } });
  const anna = person(ANNA, { isAdmin: true });
  await Promise.allSettled([
    deletePerson(client, ADMIN, ANNA),
    setAdmin(client, anna, { personId: ADMIN.personId, isAdmin: false, changesSeen: 0 }),
  ]);
  const working = await client.$transaction((store) => lockAdmins(store));
  assert.deepEqual(working, [ADMIN.personId], "a removed administrator is not a working one");
  const { isAdmin } = await client.person.findUniqueOrThrow({ where: { id: ADMIN.personId } });
  assert.ok(isAdmin);
});

test("whoever has lost the rights meanwhile removes nobody", async (t) => {
  const client = await training(t);
  await client.person.update({ where: { id: ANNA }, data: { isAdmin: true } });
  const former = person(MARIA, { isAdmin: true });
  const work = deletePerson(client, former, "pavel-roshchin");
  assert.equal(await refusal(work), "Это доступно только администратору");
});

test("a person comes back without a grade that was deleted meanwhile", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.saveEntry({ kind: "grade", name: "Ушедший" });
  const grade = await client.grade.findFirstOrThrow({ where: { name: "Ушедший" } });
  await client.person.update({ where: { id: ANNA }, data: { gradeId: grade.id } });
  await deletePerson(client, ADMIN, ANNA);
  await api.deleteEntry({ kind: "grade", id: grade.id });
  const entry = await trashOf(client, ANNA);
  await restoreTrash(client, ADMIN, entry.id);
  const back = await client.person.findUniqueOrThrow({ where: { id: ANNA } });
  assert.equal(back.gradeId, null);
});

test("a malformed or unknown person snapshot stays in the trash", async (t) => {
  const client = await training(t);
  await deletePerson(client, ADMIN, ANNA);
  const { id } = await trashOf(client, ANNA);
  for (const data of [
    { schemaVersion: 2, teamId: null },
    { schemaVersion: 1, teamId: 7 },
  ]) {
    await client.trash.update({ where: { id }, data: { data } });
    await assert.rejects(restoreTrash(client, ADMIN, id), /Вернуть это пока нельзя/u);
    const trash = await trashOf(client, ANNA);
    const person = await client.person.findUniqueOrThrow({ where: { id: ANNA } });
    assert.equal(trash.id, id);
    assert.ok(person.deletedAt);
  }
});
