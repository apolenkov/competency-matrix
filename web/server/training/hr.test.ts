// The training people have job titles and HR grades that give all three verdicts.
import assert from "node:assert/strict";
import test from "node:test";

import type { Verdict } from "../../contract/admin.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { peopleList } from "../people-list/people-list.ts";
import { openTestDatabase } from "../store/testing.fixtures.ts";
import { fillDemo } from "./hr.ts";
import { TRAINING_ADMIN } from "./training-people.ts";

test("everyone has a job title and a grade, and all three verdicts occur", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await fillDemo(client);
  await fillDemo(client);
  const admin = { personId: TRAINING_ADMIN.id, isAdmin: true };
  const list = await peopleList(client, admin);
  assert.ok(list.rows.every(({ jobTitle, grade }) => jobTitle !== null && grade !== null));
  assert.ok(list.rows.some((row) => row.roles.length >= 2));
  const { people } = await adminSheet(client, admin, "read");
  const verdicts = new Set(people.map(({ verdict }) => verdict));
  assert.ok(["above", "below", "match"].every((verdict) => verdicts.has(verdict as Verdict)));
  assert.equal(await client.grade.count(), 3);
});
