// Nobody receives their own grade: no level, no score, no marks of the tech lead, before the issue or after it.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { appRouter } from "../api/router.ts";
import {
  ADMIN,
  FOREIGN,
  HOST,
  person,
  refusal,
  talked,
  TALKING,
  training,
} from "./blind.fixtures.ts";
import { ownResultSheet, resultSheet } from "./result-sheet.ts";
import { selfSheet } from "./sheets.ts";
import { talkSheet } from "./talk-sheet.ts";

const GRADE_KEY =
  /"(?:assignedLevel|score|points|level|thresholds|growth|lead|leadNote|leadAbove)":/u;

for (const isAdmin of [false, true]) {
  const who = isAdmin ? "an assessed administrator" : "the employee";
  test(`${who} gets no grade, score or level of their own`, async (t) => {
    const client = await training(t);
    const viewer = person(TALKING, { isAdmin });
    const reviewId = await talked(client);
    await callerOf(client, HOST).issue({ reviewId });
    assert.equal(await refusal(resultSheet(client, viewer, reviewId)), FOREIGN);
    assert.equal(await ownResultSheet(client, viewer), null);
    const closed = [
      await refusal(ratingsView(client, viewer, reviewId)),
      await refusal(talkSheet(client, viewer, reviewId)),
    ];
    assert.doesNotMatch(JSON.stringify(closed), GRADE_KEY);
    if (isAdmin) assert.deepEqual(closed, [FOREIGN, FOREIGN]);
    const sheet = required((await selfSheet(client, viewer)) ?? undefined);
    assert.doesNotMatch(JSON.stringify(sheet), GRADE_KEY);
    const api = callerOf(client, viewer);
    // The only action of the employee after the issue is typed to answer with nothing. The sheet
    // lists the whole catalogue, so the ask is typed about a skill the person has really answered.
    const skillId = required(sheet.skills.find(({ value }) => value !== null)).id;
    await api.ask({ reviewId, skillId, example: "Пример" });
    const others = await resultSheet(client, ADMIN, reviewId);
    assert.match(JSON.stringify(others), GRADE_KEY);
    if (!isAdmin) return;
    const { people } = await adminSheet(client, viewer, "read");
    const own = required(people.find((row) => row.personId === TALKING));
    assert.deepEqual([own.assignedLevel, own.points, own.level], [null, null, null]);
  });
}

test("a result nobody has seen cannot be marked as read", () => {
  assert.equal(Object.hasOwn(appRouter._def.procedures, "markRead"), false);
});
