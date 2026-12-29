// The invented people of the first page: the training mode offers them, the work mode knows none.
import assert from "node:assert/strict";
import test from "node:test";

import { hashPassword } from "../auth/password.ts";
import { signInWithPassword } from "../auth/password-sign-in.ts";
import { openTestDatabase } from "../store/testing.fixtures.ts";
import { trainingPeople } from "./accounts.ts";
import { fillTraining } from "./fill.ts";
import { fillDemo } from "./hr.ts";
import { TRAINING_ADMIN } from "./training-people.ts";

test("everyone offered signs in, and the mark tells the role", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await fillDemo(client);
  const people = await trainingPeople(client, "TRAINING");
  assert.equal(people.length, await client.person.count());
  assert.deepEqual(
    people.slice(0, 3).map(({ caption }) => caption),
    ["Нина Полевая · Администратор", "Виктор Озеров · Лид", "Анна Берёзова · Сотрудник"],
  );
  for (const { email, password } of people) {
    const outcome = await signInWithPassword(client, { email, password, address: "198.51.100.7" });
    assert.ok("key" in outcome, email);
  }
});

test("a database filled before the passwords gets them, a changed one stays", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await fillTraining(client);
  assert.equal(await client.person.count({ where: { passwordHash: { not: null } } }), 0);
  const where = { id: TRAINING_ADMIN.id };
  await client.person.update({ where, data: { passwordHash: "named by a trainee" } });
  await fillDemo(client);
  assert.equal(await client.person.count({ where: { passwordHash: null } }), 0);
  const { passwordHash } = await client.person.findUniqueOrThrow({ where });
  assert.equal(passwordHash, "named by a trainee");
});

test("the list offers the present address, and no password once the person has named another", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await fillDemo(client);
  const offered = async () => {
    const people = await trainingPeople(client, "TRAINING");
    return people.find((person) => person.caption.startsWith("Нина Полевая"));
  };
  const where = { id: TRAINING_ADMIN.id };
  await client.person.update({ where, data: { email: "moved@example.test" } });
  const moved = await offered();
  assert.equal(moved?.email, "moved@example.test");
  assert.notEqual(moved.password, "");
  const passwordHash = await hashPassword("training-named-by-a-trainee");
  await client.person.update({ where, data: { passwordHash } });
  const changed = await offered();
  assert.deepEqual([changed?.email, changed?.password], ["moved@example.test", ""]);
  await client.person.update({ where, data: { email: null } });
  assert.equal(await offered(), undefined, "nothing to sign in by");
});

test("a removed person is not offered", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await fillTraining(client);
  const before = await trainingPeople(client, "TRAINING");
  await client.person.update({ where: { id: "igor-lugov" }, data: { deletedAt: new Date() } });
  const after = await trainingPeople(client, "TRAINING");
  assert.equal(after.length, before.length - 1);
});

test("the work mode offers nobody, whoever is in the database", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await fillTraining(client);
  assert.deepEqual(await trainingPeople(client, "WORK"), []);
});
