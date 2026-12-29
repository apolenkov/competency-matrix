// The numbers of the sheets and of the issued result are those of evaluateRole.
import assert from "node:assert/strict";
import test from "node:test";

import { loadCatalog } from "../../../src/io/catalog.ts";
import { ROLES } from "../../../src/io/catalog-files.ts";
import { evaluateRole, type RoleResult } from "../../../src/logic/evaluate-role.ts";
import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import {
  ADMIN,
  HOST,
  person,
  shortCourse,
  talked,
  TALKING,
  training,
  WAITING,
} from "./blind.fixtures.ts";
import { ownResultSheet, resultSheet } from "./result-sheet.ts";
import { talkSheet } from "./talk-sheet.ts";

/**
The calculation of the workbook over the sent ratings, past all the code of the web.
*/
async function calculated(client: PrismaClient, personId: string): Promise<RoleResult> {
  const review = required(
    (await client.review.findFirst({
      where: { personId, period: { closedAt: null } },
      include: { ratings: { where: { sentAt: { not: null } } } },
    })) ?? undefined,
  );
  const { skills, thresholds } = loadCatalog();
  const query = { period: 202_612, employeeId: personId };
  const assessments = skills.map(({ id }) => {
    const mark = (side: string): number | null =>
      review.ratings.find((row) => row.skillId === id && row.side === side)?.value ?? null;
    return { ...query, skillId: id, self: mark("SELF"), lead: mark("LEAD"), note: "", source: "" };
  });
  const roles: readonly string[] = ROLES;
  const role = roles.indexOf(review.role);
  return evaluateRole({ skills, thresholds, employees: [], assessments }, { ...query, role });
}

test("every score and level on the sheets is the one of evaluateRole", async (t) => {
  const client = await training(t);
  const short = await shortCourse(client);
  for (const [personId, isPreliminary] of [
    [TALKING, false],
    [WAITING, true],
  ] as const) {
    const reviewId = await talked(client, personId);
    const { points, level } = await calculated(client, personId);
    const expected = { points, level, isPreliminary };
    const talk = await talkSheet(client, HOST, reviewId);
    assert.deepEqual(talk.score, expected);
    const { people } = await adminSheet(client, ADMIN, "read");
    const row = required(people.find((each) => each.reviewId === reviewId));
    assert.deepEqual([row.points, row.level, row.isPreliminary], [points, level, isPreliminary]);
    await callerOf(client, HOST).issue({ reviewId });
    const result = await resultSheet(client, ADMIN, reviewId);
    assert.deepEqual(result.score, expected);
    assert.equal(await ownResultSheet(client, person(personId)), null);
  }
  assert.ok(short.rest.length > 0);
});

test("the result stays whatever changes after the issue, and a look of the administrator is kept", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  await callerOf(client, HOST).issue({ reviewId });
  const before = await resultSheet(client, ADMIN, reviewId);
  await client.rating.updateMany({ where: { reviewId }, data: { value: 0 } });
  await client.person.updateMany({ data: { name: "Другое" } });
  await client.review.update({ where: { id: reviewId }, data: { agreement: "Другое" } });
  assert.deepEqual(await resultSheet(client, ADMIN, reviewId), before);
  const views = { actorId: ADMIN.personId, action: "VIEW_RATINGS" as const, targetId: TALKING };
  assert.equal(await client.auditEvent.count({ where: views }), 1);
});
