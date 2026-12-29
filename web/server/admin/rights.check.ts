// Needs a real PostgreSQL with the training people: the embedded one has a single connection and never races.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { type TestContext } from "node:test";

import type { PrismaClient } from "../../generated/client.ts";
import { type Api, callerOf } from "../api/caller.fixtures.ts";
import { findPerson, signInPerson } from "../auth/saml-person.ts";
import { person } from "../review/blind.fixtures.ts";
import { readSettings } from "../settings.ts";
import { checkMode, connect, inTransaction } from "../store/database.ts";
import { NOT_ADMIN } from "./work.ts";

const ROUNDS = 25;

/**
The check writes people and rights, so it opens a training database only.
*/
async function trainingClient(t: TestContext): Promise<PrismaClient> {
  const settings = readSettings();
  assert.ok(settings.databaseUrl);
  assert.equal(settings.mode, "TRAINING");
  const client = await connect(settings);
  t.after(() => client.$disconnect());
  await checkMode(client, "TRAINING");
  return client;
}

/**
Two administrators act against each other at once: every time one is refused and one stays.
*/
async function raceTwo(
  client: PrismaClient,
  act: (api: Api, personId: string) => Promise<void>,
): Promise<void> {
  const add = () => client.person.create({ data: { name: "Сменщик" }, select: { id: true } });
  const { id: first } = await add();
  const { id: second } = await add();
  const ids = [first, second];
  const pair = { id: { in: ids } };
  const by = (actorId: string, personId: string): Promise<void> =>
    act(callerOf(client, person(actorId, { isAdmin: true })), personId);
  try {
    for (let round = 0; round < ROUNDS; round += 1) {
      await client.trash.deleteMany({ where: { refId: { in: ids } } });
      await client.person.updateMany({ where: pair, data: { isAdmin: true, deletedAt: null } });
      const answers = await Promise.allSettled([by(first, second), by(second, first)]);
      const refusals = answers.flatMap((answer) =>
        answer.status === "rejected" ? (answer.reason as Error).message : [],
      );
      assert.deepEqual(refusals, [NOT_ADMIN]);
      const working = { ...pair, isAdmin: true, deletedAt: null };
      assert.equal(await client.person.count({ where: working }), 1);
    }
  } finally {
    await client.person.updateMany({ where: pair, data: { isAdmin: false } });
  }
}

test("of two administrators who take each other's rights at once one is refused", async (t) => {
  const client = await trainingClient(t);
  await raceTwo(client, async (api, personId) => {
    const where = { action: "CHANGE_ACCESS", targetId: personId } as const;
    const changesSeen = await client.auditEvent.count({ where });
    await api.setAdmin({ personId, isAdmin: false, changesSeen });
  });
});

test("of two administrators who remove each other at once one is refused", async (t) => {
  const client = await trainingClient(t);
  await raceTwo(client, async (api, personId) => {
    await api.deletePerson({ personId });
  });
});

test("a sign-in through the company beside the removal leaves no session", async (t) => {
  const client = await trainingClient(t);
  const subject = randomUUID();
  const { id: personId } = await client.person.create({
    data: { name: "Уходящий", ssoSubject: subject },
  });
  const { id: adminId } = await client.person.create({ data: { name: "Сменщик", isAdmin: true } });
  const api = callerOf(client, person(adminId, { isAdmin: true }));
  try {
    for (let round = 0; round < ROUNDS; round += 1) {
      await client.trash.deleteMany({ where: { refId: personId } });
      await client.person.update({ where: { id: personId }, data: { deletedAt: null } });
      await Promise.all([
        api.deletePerson({ personId }),
        signInPerson(client, { subject, email: undefined }, randomUUID()),
      ]);
      assert.equal(await client.session.count({ where: { personId } }), 0);
    }
  } finally {
    await client.person.update({ where: { id: adminId }, data: { isAdmin: false } });
  }
});

test("a sign-in through the company holds the person until its session is written", async (t) => {
  const client = await trainingClient(t);
  const identity = { subject: randomUUID(), email: undefined };
  const { id } = await client.person.create({
    data: { name: "Входящий", ssoSubject: identity.subject },
  });
  // A removal must wait for sign-in. Ask for the same lock with an immediate failure instead.
  const take = () =>
    client.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${id} FOR UPDATE NOWAIT`;
  await inTransaction(client, async (store) => {
    assert.equal(await findPerson(store, identity), id);
    await assert.rejects(take(), /55P03|could not obtain lock/u);
  });
  await take();
  await client.person.update({ where: { id }, data: { deletedAt: new Date() } });
  assert.equal(await signInPerson(client, identity, randomUUID()), null);
  assert.equal(await client.session.count({ where: { personId: id } }), 0);
});
