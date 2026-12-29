// Needs a real PostgreSQL: the embedded one has a single connection, so its transactions never overlap.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { readSettings } from "../settings.ts";
import { connect } from "../store/database.ts";
import { takeTry } from "./attempts.ts";

const ROUNDS = 25;

test("tries at once never pass the limits", async (t) => {
  const client = await connect(readSettings());
  t.after(() => client.$disconnect());
  for (let round = 0; round < ROUNDS; round += 1) {
    const [email, address] = [`${randomUUID()}@example.test`, randomUUID()];
    const oneEmail = await Promise.all(
      Array.from({ length: 10 }, () => takeTry(client, { email, address: randomUUID() })),
    );
    assert.equal(oneEmail.filter(Boolean).length, 5);
    const oneAddress = await Promise.all(
      Array.from({ length: 40 }, () => takeTry(client, { email: randomUUID(), address })),
    );
    assert.equal(oneAddress.filter(Boolean).length, 30);
  }
});
