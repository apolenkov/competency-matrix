// Two independent PostgreSQL connections: a commit must not change an open snapshot.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { readSettings } from "../settings.ts";
import { connect, inSnapshot, inTransaction } from "./database.ts";

test("a snapshot sees neither a pending insert nor its later commit", async (t) => {
  const settings = readSettings();
  assert.ok(settings.databaseUrl);
  assert.equal(settings.mode, "TRAINING");
  const reader = await connect(settings);
  t.after(() => reader.$disconnect());
  const writer = await connect(settings);
  t.after(() => writer.$disconnect());
  const where = { id: randomUUID() };
  try {
    await inSnapshot(reader, async (snapshot) => {
      await inTransaction(writer, async (store) => {
        const data = { ...where, name: "Учебный продукт", position: 0, deletedAt: new Date() };
        await store.product.create({ data });
        assert.equal(await store.product.count({ where }), 1);
        assert.equal(await snapshot.product.count({ where }), 0);
      });
      assert.equal(await snapshot.product.count({ where }), 0);
    });
    assert.equal(await reader.product.count({ where }), 1);
  } finally {
    await writer.product.deleteMany({ where });
  }
});
