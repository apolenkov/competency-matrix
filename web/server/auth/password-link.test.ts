// The one-time link by which a person names their own password.
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { inTransaction } from "../store/database.ts";
import { openTestDatabase } from "../store/testing.fixtures.ts";
import { didSetPassword } from "./password-link.fixtures.ts";
import { isLinkOpen, writePasswordLink } from "./password-link.ts";
import { signInWithPassword } from "./password-sign-in.ts";
import { startSession } from "./session.fixtures.ts";
import { whoIs } from "./session.ts";

const EMAIL = "person@example.test";
const FIRST = "training-first-password";
const SECOND = "training-second-password";
const DAY_MS = 86_400_000;

interface Setting {
  readonly client: PrismaClient;
  readonly personId: string;
  readonly give: () => Promise<string>;
}

async function setting(t: TestContext): Promise<Setting> {
  const { client, close } = await openTestDatabase();
  t.after(close);
  const { id } = await client.person.create({ data: { name: "Person", email: EMAIL } });
  const give = async (): Promise<string> => {
    const path = await inTransaction(client, (store) => writePasswordLink(store, id));
    return required(path.split("#", 2)[1]);
  };
  return { client, personId: id, give };
}

async function canEnter(client: PrismaClient, password: string): Promise<boolean> {
  const attempt = { email: EMAIL, password, address: "198.51.100.7" };
  return "key" in (await signInWithPassword(client, attempt));
}

test("the link lives seven days and only the hash of its token is kept", async (t) => {
  const { client, give } = await setting(t);
  const token = await give();
  assert.match(token, /^[-\w]{43}$/u);
  const link = await client.passwordLink.findFirstOrThrow();
  assert.ok(!JSON.stringify(link).includes(token));
  const left = link.expiresAt.getTime() - Date.now();
  assert.ok(left > 7 * DAY_MS - 60_000 && left <= 7 * DAY_MS);
});

test("the link works once and a used one says the same as an unknown one", async (t) => {
  const { client, give } = await setting(t);
  const token = await give();
  assert.ok(await isLinkOpen(client, token));
  assert.ok(await didSetPassword(client, token, FIRST));
  for (const dead of [token, "unknown", ""]) {
    assert.equal(await isLinkOpen(client, dead), false);
    assert.equal(await didSetPassword(client, dead, SECOND), false);
  }
  assert.ok(await canEnter(client, FIRST));
  assert.equal(await canEnter(client, SECOND), false);
});

test("on the eighth day the link is dead and names no password", async (t) => {
  const { client, give } = await setting(t);
  const token = await give();
  await client.passwordLink.updateMany({ data: { expiresAt: new Date(Date.now() - 1) } });
  assert.equal(await isLinkOpen(client, token), false);
  assert.equal(await didSetPassword(client, token, FIRST), false);
  const { passwordHash } = await client.person.findFirstOrThrow();
  assert.equal(passwordHash, null);
});

test("a new link ends the old one and changes a forgotten password", async (t) => {
  const { client, give } = await setting(t);
  await didSetPassword(client, await give(), FIRST);
  const old = await give();
  const fresh = await give();
  assert.equal(await didSetPassword(client, old, SECOND), false);
  assert.ok(await didSetPassword(client, fresh, SECOND));
  assert.equal(await canEnter(client, FIRST), false);
  assert.ok(await canEnter(client, SECOND));
});

test("of two requests at once one takes the link", async (t) => {
  const { client, give } = await setting(t);
  const token = await give();
  const taken = await Promise.all([FIRST, SECOND].map((it) => didSetPassword(client, token, it)));
  assert.deepEqual(taken.filter(Boolean), [true]);
});

test("a new password ends the sessions of this person and of nobody else", async (t) => {
  const { client, personId, give } = await setting(t);
  const other = await client.person.create({ data: { name: "Other" } });
  const [own, foreign] = [
    await startSession(client, personId),
    await startSession(client, other.id),
  ];
  await didSetPassword(client, await give(), FIRST);
  assert.equal(await whoIs(client, own), null);
  const viewer = await whoIs(client, foreign);
  assert.equal(viewer?.name, "Other");
});

test("a new password opens the mail closed by wrong ones and leaves the limit of the address", async (t) => {
  const { client, give } = await setting(t);
  const token = await give();
  for (let attempt = 0; attempt < 5; attempt += 1) await canEnter(client, SECOND);
  const tries = await client.signInTry.count();
  assert.ok(await didSetPassword(client, token, FIRST));
  assert.equal(await client.signInTry.count(), tries);
  assert.ok(await canEnter(client, FIRST));
});

test("the link of a person who has left is dead", async (t) => {
  const { client, give } = await setting(t);
  const token = await give();
  await client.person.updateMany({ data: { deletedAt: new Date() } });
  assert.equal(await isLinkOpen(client, token), false);
  assert.equal(await didSetPassword(client, token, FIRST), false);
});
