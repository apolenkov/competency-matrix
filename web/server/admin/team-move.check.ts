// Two PostgreSQL connections. Hold the opening lock while the second writer tries to move a person.
import assert from "node:assert/strict";
import test from "node:test";

import { readSettings } from "../settings.ts";
import { connect, inTransaction } from "../store/database.ts";
import { lockPeriods } from "../store/periods.ts";
import { lockTeams } from "../store/teams.ts";

test("a move waits for the opening transaction even without open reviews", async (t) => {
  const settings = readSettings();
  assert.ok(settings.databaseUrl);
  assert.equal(settings.mode, "TRAINING");
  const opening = await connect(settings);
  t.after(() => opening.$disconnect());
  const moving = await connect(settings);
  t.after(() => moving.$disconnect());
  const attempt = () =>
    inTransaction(moving, async (store) => {
      await store.$executeRaw`SET LOCAL lock_timeout = '500ms'`;
      await lockTeams(store);
    });
  await inTransaction(opening, async (store) => {
    await lockPeriods(store);
    await assert.rejects(attempt(), /55P03|lock timeout/u);
  });
  await attempt();
});
