// The sign-in with a password and the limits of guessing.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { type TestContext } from "node:test";

import type { Prisma, PrismaClient } from "../../generated/client.ts";
import { openTestDatabase } from "../store/testing.fixtures.ts";
import { takeTry } from "./attempts.ts";
import { hashPassword } from "./password.ts";
import { type PasswordOutcome, signInWithPassword } from "./password-sign-in.ts";
import { whoIs } from "./session.ts";

const EMAIL = "known@example.test";
const UNKNOWN = "nobody@example.test";
const RIGHT = "training-right-password";
const WRONG = "training-wrong-password";
const REFUSED = { problem: "wrong" };
const LOCKED = { problem: "locked" };
const HASH = await hashPassword(RIGHT);
const OTHER_HASH = await hashPassword("training-other-password");
const MINUTE_MS = 60_000;

async function withPerson(
  t: TestContext,
  data: Partial<Prisma.PersonCreateInput> = {},
): Promise<PrismaClient> {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await client.person.create({
    data: { name: "Known", email: EMAIL, passwordHash: HASH, isAdmin: true, ...data },
  });
  return client;
}

interface From {
  readonly email?: string;
  readonly address?: string;
}

function enter(
  client: PrismaClient,
  password: string,
  { email = EMAIL, address = "198.51.100.7" }: From = {},
): Promise<PasswordOutcome> {
  return signInWithPassword(client, { email, password, address });
}

async function failFive(client: PrismaClient, email: string): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    assert.deepEqual(await enter(client, WRONG, { email }), REFUSED);
  }
}

test("a right password opens the session of that very person", async (t) => {
  const client = await withPerson(t);
  const outcome = await enter(client, RIGHT, { email: "  Known@Example.test " });
  assert.ok("key" in outcome);
  const viewer = await whoIs(client, outcome.key);
  assert.equal(viewer?.name, "Known");
  assert.equal(viewer.isAdmin, true);
  assert.equal(await client.auditEvent.count({ where: { action: "SIGN_IN" } }), 1);
});

test("an unknown address, a wrong password and a person without one get the same answer", async (t) => {
  const client = await withPerson(t);
  await client.person.create({ data: { name: "New", email: "new@example.test" } });
  assert.deepEqual(await enter(client, WRONG), REFUSED);
  const nullCharacter = "\u{0}";
  for (const email of [
    UNKNOWN,
    "new@example.test",
    "",
    "not an address",
    `a${nullCharacter}b@example.test`,
  ]) {
    assert.deepEqual(await enter(client, RIGHT, { email }), REFUSED, email);
  }
  assert.equal(await client.session.count(), 0);
});

test("a person who has left is not let in", async (t) => {
  const removed = await withPerson(t, { deletedAt: new Date() });
  assert.deepEqual(await enter(removed, RIGHT), REFUSED);
  const inactive = await withPerson(t, { isActive: false });
  assert.deepEqual(await enter(inactive, RIGHT), REFUSED);
});

test("five wrong passwords close a known and an unknown address alike", async (t) => {
  const client = await withPerson(t);
  for (const email of [EMAIL, UNKNOWN]) {
    await failFive(client, email);
    assert.deepEqual(await enter(client, RIGHT, { email }), LOCKED, email);
  }
  const pauses = await client.signInFailure.findMany({ select: { lockedUntil: true } });
  for (const { lockedUntil } of pauses) {
    const left = (lockedUntil?.getTime() ?? 0) - Date.now();
    assert.ok(left > 14 * MINUTE_MS && left <= 15 * MINUTE_MS, String(left));
  }
});

test("when the pause is over the right password works and the count begins anew", async (t) => {
  const client = await withPerson(t);
  await failFive(client, EMAIL);
  await client.signInFailure.updateMany({ data: { lockedUntil: new Date(Date.now() - 1) } });
  assert.deepEqual(await enter(client, WRONG), REFUSED);
  assert.ok("key" in (await enter(client, RIGHT)));
});

test("a success forgets the wrong passwords before it, the fifth try included", async (t) => {
  const client = await withPerson(t);
  for (let round = 0; round < 2; round += 1) {
    for (let attempt = 0; attempt < 4; attempt += 1) await enter(client, WRONG);
    assert.ok("key" in (await enter(client, RIGHT)));
  }
  assert.equal(await client.signInFailure.count(), 0);
});

test("ten wrong passwords at once do not slip past the limit", async (t) => {
  const client = await withPerson(t);
  const outcomes = await Promise.all(Array.from({ length: 10 }, () => enter(client, WRONG)));
  const locked = outcomes.filter((outcome) => "problem" in outcome && outcome.problem === "locked");
  assert.equal(locked.length, 5);
  assert.deepEqual(await enter(client, RIGHT), LOCKED);
});

test("the thirty-first try from one address is refused, another address is not touched", async (t) => {
  const client = await withPerson(t);
  const address = "198.51.100.7";
  const tries = await Promise.all(
    Array.from({ length: 31 }, (_, index) =>
      takeTry(client, { email: `${index}@example.test`, address }),
    ),
  );
  assert.equal(tries.filter(Boolean).length, 30);
  assert.deepEqual(await enter(client, RIGHT, { address }), LOCKED);
  assert.ok("key" in (await enter(client, RIGHT, { address: "198.51.100.8" })));
  await client.signInTry.updateMany({ data: { at: new Date(Date.now() - 16 * MINUTE_MS) } });
  assert.ok("key" in (await enter(client, RIGHT, { address })));
  assert.equal(await client.signInTry.count(), 0, "the old tries are cleared");
});

/**
Wrong passwords from the one address, each for a mail of its own, so that no mail is closed first.
*/
async function guess(client: PrismaClient, most: number): Promise<void> {
  for (let attempt = 0; attempt < most; attempt += 1) {
    const email = `${randomUUID()}@example.test`;
    assert.deepEqual(await enter(client, WRONG, { email }), REFUSED);
  }
}

test("forty people behind one address sign in one after another", async (t) => {
  const client = await withPerson(t);
  for (let person = 0; person < 40; person += 1) {
    assert.ok("key" in (await enter(client, RIGHT)), String(person));
  }
  assert.equal(await client.signInTry.count(), 0);
});

test("thirty wrong passwords close the address for a right one too", async (t) => {
  const client = await withPerson(t);
  await guess(client, 30);
  assert.deepEqual(await enter(client, RIGHT), LOCKED);
});

test("a right password gives back its own place and none of the wrong ones", async (t) => {
  const client = await withPerson(t);
  await guess(client, 29);
  for (let time = 0; time < 3; time += 1) assert.ok("key" in (await enter(client, RIGHT)));
  assert.equal(await client.signInTry.count(), 29);
  await guess(client, 1);
  assert.deepEqual(await enter(client, RIGHT), LOCKED);
});

test("the database holds neither the typed address nor the password", async (t) => {
  const client = await withPerson(t);
  await enter(client, WRONG, { email: UNKNOWN });
  await enter(client, RIGHT);
  await enter(client, WRONG);
  const kept = JSON.stringify([
    await client.signInFailure.findMany(),
    await client.signInTry.findMany(),
    await client.auditEvent.findMany(),
    await client.session.findMany(),
    await client.person.findMany(),
  ]);
  for (const secret of [UNKNOWN, WRONG, RIGHT, "198.51.100.7"]) assert.ok(!kept.includes(secret));
});

test("a password changed while the old one was being checked opens nothing", async (t) => {
  const client = await withPerson(t);
  let changes = 0;
  // The change lands right after the hash has been read, before the slow check of the password ends.
  const slow = client.$extends({
    query: {
      person: {
        findUnique: async ({ args, query }) => {
          const found = await query(args);
          const { count } = await client.person.updateMany({ data: { passwordHash: OTHER_HASH } });
          changes += count;
          return found;
        },
      },
    },
  }) as unknown as PrismaClient;
  assert.deepEqual(await enter(slow, RIGHT), REFUSED);
  assert.equal(changes, 1);
  assert.equal(await client.session.count(), 0);
});

test("the limits hold whatever the time zone of the database is", async (t) => {
  for (const zone of ["America/New_York", "Pacific/Kiritimati"]) {
    const client = await withPerson(t);
    await client.$executeRaw`SELECT set_config('TimeZone', ${zone}, false)`;
    const address = "198.51.100.7";
    for (let attempt = 0; attempt < 30; attempt += 1) {
      assert.ok(await takeTry(client, { email: `${attempt}@example.test`, address }), zone);
    }
    assert.equal(await takeTry(client, { email: UNKNOWN, address }), null, zone);
    const tries = await client.signInTry.findMany({ select: { at: true } });
    for (const { at } of tries) assert.ok(Math.abs(Date.now() - at.getTime()) < MINUTE_MS, zone);
  }
});
