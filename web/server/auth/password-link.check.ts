// Needs a real PostgreSQL: the embedded one has a single connection, so its transactions never overlap.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { readSettings } from "../settings.ts";
import { connect, inTransaction, type Store } from "../store/database.ts";
import { isPasswordOf } from "./password.ts";
import { didSetPassword } from "./password-link.fixtures.ts";
import { closePasswordLink, isLinkOpen, writePasswordLink } from "./password-link.ts";

const ROUNDS = 10;
const AT_ONCE = 5;

const WAIT_MS = 20;

async function newLink(client: PrismaClient, personId: string): Promise<string> {
  const path = await inTransaction(client, (store) => writePasswordLink(store, personId));
  return required(path.split("#", 2)[1]);
}

async function raceOnce(client: PrismaClient, personId: string): Promise<void> {
  const token = await newLink(client, personId);
  const passwords = Array.from({ length: AT_ONCE }, () => randomUUID());
  const taken = await Promise.all(passwords.map((it) => didSetPassword(client, token, it)));
  assert.equal(taken.filter(Boolean).length, 1);
  const { passwordHash } = await client.person.findUniqueOrThrow({ where: { id: personId } });
  const winner = required(passwords[taken.indexOf(true)]);
  assert.ok(await isPasswordOf(winner, passwordHash), "the password is of whoever was told yes");
}

test("of requests at once one takes the link and names the password", async (t) => {
  const client = await connect(readSettings());
  t.after(() => client.$disconnect());
  const email = `${randomUUID()}@example.test`;
  const { id } = await client.person.create({ data: { name: "Race", email } });
  for (let round = 0; round < ROUNDS; round += 1) await raceOnce(client, id);
  // The person stays in the database of the check, but no longer among the working ones.
  await client.person.update({ where: { id }, data: { isActive: false, deletedAt: new Date() } });
});

/**
Ends when somebody waits for what this transaction holds.
*/
async function untilWaitedFor(store: Store): Promise<void> {
  const [answer] = await store.$queryRaw<{ waits: boolean }[]>`
    SELECT count(*) > 0 AS waits FROM pg_locks
    WHERE NOT granted AND pg_backend_pid() = ANY (pg_blocking_pids(pid))`;
  if (required(answer).waits) return;
  await sleep(WAIT_MS);
  await untilWaitedFor(store);
}

test("a new password waits for the removal of its person and then opens nothing", async (t) => {
  const client = await connect(readSettings());
  t.after(() => client.$disconnect());
  const { id } = await client.person.create({ data: { name: "Leaving" } });
  const token = await newLink(client, id);
  const { setting } = await inTransaction(client, async (store) => {
    await store.person.update({ where: { id }, data: { deletedAt: new Date() } });
    const answer = didSetPassword(client, token, randomUUID());
    await untilWaitedFor(store);
    // The removal asks for the link last: held by the other side, it would stop them both.
    await closePasswordLink(store, id);
    // Not the bare promise: the transaction would wait for the one who waits for it.
    return { setting: answer };
  });
  assert.equal(await setting, false);
  assert.equal(await isLinkOpen(client, token), false);
  const { passwordHash } = await client.person.findUniqueOrThrow({ where: { id } });
  assert.equal(passwordHash, null);
});
