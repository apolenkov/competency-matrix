import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { didSetPassword } from "../auth/password-link.fixtures.ts";
import { signInWithPassword } from "../auth/password-sign-in.ts";
import { openTestDatabase } from "../store/testing.fixtures.ts";
import { fillTraining } from "../training/fill.ts";
import { firstAdminLink, prepareWork } from "./work.ts";

const EMAIL = "first@example.test";

test("an empty database becomes a working one with one administrator", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await assert.rejects(prepareWork(client, undefined), /FIRST_ADMIN_EMAIL/u);
  await prepareWork(client, EMAIL);
  await prepareWork(client, "second@example.test");
  const select = { name: true, email: true, isAdmin: true } as const;
  const people = await client.person.findMany({ select });
  assert.deepEqual(people, [{ name: "Администратор", email: EMAIL, isAdmin: true }]);
});

test("a training database never becomes a working one", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await fillTraining(client);
  const before = await client.person.count();
  await assert.rejects(prepareWork(client, EMAIL), /TRAINING/u);
  assert.equal(await client.person.count(), before);
});

test("a working database is never filled with invented people", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await prepareWork(client, EMAIL);
  await assert.rejects(fillTraining(client), /WORK/u);
  assert.equal(await client.person.count(), 1);
  assert.equal(await client.period.count(), 0);
});

test("a database with people and no mode is never filled with invented people", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await client.person.create({ data: { bookId: "E-901", name: "Загруженный человек" } });
  await assert.rejects(fillTraining(client), /people but no mode/u);
  assert.equal(await client.person.count(), 1);
  assert.equal(await client.installation.count(), 0);
  assert.equal(await client.period.count(), 0);
});

test("the address of the first administrator is kept in lower case", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await prepareWork(client, "First@Example.test");
  const people = await client.person.findMany({ select: { email: true } });
  assert.deepEqual(people, [{ email: EMAIL }]);
});

test("the first administrator names a password by the link of the command and signs in", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await prepareWork(client, EMAIL);
  const path = await firstAdminLink(client, EMAIL);
  const password = "training-first-admin";
  const token = required(path.split("#", 2)[1]);
  assert.ok(await didSetPassword(client, token, password));
  const attempt = { email: EMAIL, password, address: "198.51.100.7" };
  assert.ok("key" in (await signInWithPassword(client, attempt)));
  assert.equal(await client.auditEvent.count({ where: { action: "SIGN_IN_LINK" } }), 1);
});

test("the command gives a link to nobody but a working administrator", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await prepareWork(client, EMAIL);
  await client.person.create({ data: { name: "Employee", email: "employee@example.test" } });
  for (const email of [undefined, "stranger@example.test", "employee@example.test"]) {
    await assert.rejects(firstAdminLink(client, email), /no working administrator/u);
  }
  assert.equal(await client.passwordLink.count(), 0);
});

test("a database whose administrators have no way to sign in does not start", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await prepareWork(client, EMAIL);
  await client.person.updateMany({ data: { email: null, ssoSubject: "G-first" } });
  await assert.rejects(prepareWork(client, undefined), /no administrator .* can sign in/u);
  // Through the company the same person still enters.
  await prepareWork(client, undefined, true);
  await prepareWork(client, "second@example.test");
  assert.equal(await client.person.count({ where: { isAdmin: true } }), 2);
});
