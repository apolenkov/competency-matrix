// What the database itself refuses, whatever the application asks.
import assert from "node:assert/strict";
import test from "node:test";

import { openTestDatabase } from "../store/testing.fixtures.ts";
import { fillTraining } from "../training/fill.ts";

test("the mode of a database can be neither changed nor removed", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await fillTraining(client);
  const update = client.installation.update({ where: { id: 1 }, data: { mode: "WORK" } });
  await assert.rejects(update, /written once/u);
  await assert.rejects(client.installation.delete({ where: { id: 1 } }), /written once/u);
  const installation = await client.installation.findUnique({ where: { id: 1 } });
  assert.equal(installation?.mode, "TRAINING");
});

test("the protected tables are never emptied", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  // CASCADE gets past the foreign keys, so that the trigger is what refuses.
  for (const table of [
    "Installation",
    "IssuedResult",
    "RatingChange",
    "AuditEvent",
    "Sending",
    "SelfRevision",
    "PeriodCheckpoint",
  ]) {
    const emptying = client.$executeRawUnsafe(`TRUNCATE "${table}" CASCADE`);
    await assert.rejects(emptying, /written once/u, table);
  }
});

test('a sent "cannot rate" without a reason is refused', async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await fillTraining(client);
  const where = { side: "LEAD", sentAt: { not: null } } as const;
  const data = { value: null, cannotRate: true, note: "  " };
  await assert.rejects(client.rating.updateMany({ where, data }), /Rating_sent_is_filled/u);
});

test("a result issued by a person who does not exist is refused", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await fillTraining(client);
  const review = await client.review.findFirstOrThrow({ select: { id: true } });
  const data = { reviewId: review.id, number: 1, issuedById: "nobody", content: {} };
  await assert.rejects(client.issuedResult.create({ data }), { code: "P2003" });
});

test("an address with a capital letter is refused", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  const creation = client.person.create({ data: { name: "Invented", email: "New@example.test" } });
  await assert.rejects(creation, /Person_email_lower_case/u);
  assert.equal(await client.person.count(), 0);
});
