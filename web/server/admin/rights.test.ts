// The rights of an administrator from the card: a repeat, a stale card, and what the card tells of them.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { startSession } from "../auth/session.fixtures.ts";
import { whoIs } from "../auth/session.ts";
import { ADMIN, person, refusal, training } from "../review/blind.fixtures.ts";

const ANNA = "anna-berezova";
const MARIA = "maria-snegova";
const STALE = "Права уже изменил другой администратор. Обновите карточку";

async function rightsOfAnna(client: PrismaClient) {
  const { rights } = await callerOf(client, ADMIN).personView({ personId: ANNA });
  return required(rights ?? undefined);
}

async function stateOf(client: PrismaClient): Promise<[boolean, number]> {
  const { isAdmin } = await client.person.findUniqueOrThrow({ where: { id: ANNA } });
  const where = { action: "CHANGE_ACCESS", targetId: ANNA } as const;
  return [isAdmin, await client.auditEvent.count({ where })];
}

test("a repeat after a lost reply changes nothing and adds no line to the journal", async (t) => {
  const client = await training(t);
  const press = { personId: ANNA, isAdmin: true, changesSeen: 0 };
  await callerOf(client, ADMIN).setAdmin(press);
  await callerOf(client, ADMIN).setAdmin(press);
  assert.deepEqual(await stateOf(client), [true, 1]);
});

test("neither a repeat nor a stale card undoes what another administrator has decided", async (t) => {
  const client = await training(t);
  const press = { personId: ANNA, isAdmin: true, changesSeen: 0 };
  await callerOf(client, ADMIN).setAdmin(press);
  await callerOf(client, ADMIN).setAdmin({ personId: MARIA, isAdmin: true, changesSeen: 0 });
  const maria = callerOf(client, person(MARIA, { isAdmin: true }));
  await maria.setAdmin({ personId: ANNA, isAdmin: false, changesSeen: 1 });
  assert.equal(await refusal(callerOf(client, ADMIN).setAdmin(press)), STALE);
  assert.deepEqual(await stateOf(client), [false, 2]);
  const { changes } = await rightsOfAnna(client);
  await callerOf(client, ADMIN).setAdmin({ ...press, changesSeen: changes });
  assert.deepEqual(await stateOf(client), [true, 3]);
});

test("the card tells the rights of others and nothing on the own one", async (t) => {
  const client = await training(t);
  assert.deepEqual(await rightsOfAnna(client), {
    isAdmin: false,
    changes: 0,
    signInNeed: "none",
  });
  await callerOf(client, ADMIN).setAdmin({ personId: ANNA, isAdmin: true, changesSeen: 0 });
  assert.deepEqual(await rightsOfAnna(client), { isAdmin: true, changes: 1, signInNeed: "none" });
  const own = await callerOf(client, ADMIN).personView({ personId: ADMIN.personId });
  assert.equal(own.rights, null);
});

test("saving the card leaves the rights as they are", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const { jobTitleId, gradeId, team, manualRole } = await api.personView({ personId: ANNA });
  await api.setAdmin({ personId: ANNA, isAdmin: true, changesSeen: 0 });
  const kept = { jobTitleId, gradeId, teamId: team?.id ?? null, manualRole };
  await api.savePerson({ personId: ANNA, name: "Анна Учебная", ...kept });
  assert.deepEqual(await stateOf(client), [true, 1]);
});

test("whoever has lost the rights with the screens open is refused at the next step", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.setAdmin({ personId: ANNA, isAdmin: true, changesSeen: 0 });
  const key = await startSession(client, ANNA);
  await callerOf(client, await whoIs(client, key)).personView({ personId: MARIA });
  await api.setAdmin({ personId: ANNA, isAdmin: false, changesSeen: 1 });
  const after = callerOf(client, await whoIs(client, key));
  const next = after.setAdmin({ personId: MARIA, isAdmin: true, changesSeen: 0 });
  assert.equal(await refusal(next), "Это доступно только администратору");
  assert.equal(
    await refusal(after.personView({ personId: MARIA })),
    "Это доступно только администратору",
  );
});
