// An issued result is issued in the course of the period with its points; the analysis reads the same sheet.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { ADMIN, ADMIN_LEAD, person, training, WAITING } from "../review/blind.fixtures.ts";

const ISSUED = ["anna-berezova", "maria-snegova"];
const ANNA = "anna-berezova";

test("the issued results keep their stage and points without an HR grade, and give no verdict", async (t) => {
  const client = await training(t);
  await client.person.updateMany({ data: { gradeId: null } });
  const { people } = await adminSheet(client, ADMIN, "read");
  const issued = people.filter(({ stage }) => stage === "issued");
  assert.deepEqual(
    issued.map(({ personId }) => personId).toSorted((a, b) => a.localeCompare(b)),
    ISSUED,
  );
  assert.ok(issued.every(({ points }) => points !== null));
  assert.ok(people.every(({ verdict }) => verdict === null));
});

test("the issue is closed to the person, and the stage to a blind tech lead", async (t) => {
  const client = await training(t);
  const own = await adminSheet(client, person(ANNA, { isAdmin: true }), "read");
  const mine = required(own.people.find(({ personId }) => personId === ANNA));
  const closed = [mine.stage, mine.points, mine.level, mine.verdict, mine.differences];
  assert.deepEqual(closed, [null, null, null, null, null]);
  const blind = await adminSheet(client, ADMIN_LEAD, "read");
  const waiting = required(blind.people.find(({ personId }) => personId === WAITING));
  assert.deepEqual([waiting.stage, waiting.points, waiting.verdict], [null, null, null]);
});
