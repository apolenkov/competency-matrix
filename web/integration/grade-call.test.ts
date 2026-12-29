import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../src/logic/required.ts";
import { adminSheet } from "../server/admin/admin-sheet.ts";
import { callerOf } from "../server/api/caller.fixtures.ts";
import { peopleList } from "../server/people-list/people-list.ts";
import {
  ADMIN,
  reviewOf,
  shortCourse,
  training,
  WAITING,
} from "../server/review/blind.fixtures.ts";
import { gradeCall, isAlarm, levelZones } from "../ui/admin/model.ts";

type Client = Awaited<ReturnType<typeof training>>;

test("a complete zero is below a higher grade without inventing a level", async (t) => {
  const client = await training(t);
  const { reviewId } = await shortCourse(client);
  await client.rating.updateMany({ where: { reviewId }, data: { value: 0 } });
  const level = await client.level.create({ data: { name: "Middle", fromPoints: 400 } });
  const grade = await client.grade.create({
    data: { name: "Второй", expectedLevelId: level.id, position: 1 },
  });
  await client.person.update({ where: { id: WAITING }, data: { gradeId: grade.id } });
  const { people, thresholds } = await adminSheet(client, ADMIN, "analysis");
  const row = required(people.find((entry) => entry.personId === WAITING));
  assert.deepEqual([row.points, row.level, row.verdict], [0, null, "below"]);
  assert.equal(
    gradeCall(row, levelZones(thresholds), false)?.proof,
    "Грейд Второй. Балл 0,0, Middle начинается с 400.",
  );
  const { rows } = await peopleList(client, ADMIN);
  const role = required(rows.find((entry) => entry.personId === WAITING)?.roles[0]);
  assert.deepEqual([role.points, role.level], [0, null]);
  await client.level.update({ where: { id: level.id }, data: { name: "Junior" } });
  const lowest = await adminSheet(client, ADMIN, "read");
  assert.equal(lowest.people.find((entry) => entry.personId === WAITING)?.verdict, null);
});

async function checkWarning(client: Client, isExpected: boolean) {
  const { people, thresholds } = await adminSheet(client, ADMIN, "analysis");
  const row = required(people.find((entry) => entry.personId === WAITING));
  assert.notEqual(row.points, null);
  assert.equal(row.isPreliminary, true);
  assert.equal(row.verdict, "below");
  assert.equal(isAlarm(row), isExpected);
  assert.equal(gradeCall(row, levelZones(thresholds), false) !== null, isExpected);
}

test("only numeric main answers support a grade warning, including in an issued result", async (t) => {
  const client = await training(t);
  const { reviewId, main, rest } = await shortCourse(client);
  assert.ok(rest.length > 0);
  const { id } = await client.level.create({ data: { name: "Senior+", fromPoints: 850 } });
  const grade = await client.grade.create({
    data: { name: "Высокий", expectedLevelId: id, position: 1 },
  });
  await client.person.update({ where: { id: WAITING }, data: { gradeId: grade.id } });
  await checkWarning(client, true);
  const skillId = required(main[0]);
  const admin = callerOf(client, ADMIN);
  const silent = { skillId, cannotRate: true, note: "Нет примеров" };
  await admin.adminSave({ reviewId, ratings: [silent] });
  await checkWarning(client, true);
  await admin.adminSend({ reviewId, skillIds: [skillId] });
  await checkWarning(client, false);
  await admin.openTalk({ reviewId });
  await admin.issue({ reviewId });
  await client.rating.updateMany({
    where: { reviewId, side: "ADMIN" },
    data: { value: 2, cannotRate: false },
  });
  await checkWarning(client, false);
});

async function selfComparison(client: Client) {
  const { people, thresholds } = await adminSheet(client, ADMIN, "analysis");
  const row = required(people.find((entry) => entry.personId === WAITING));
  assert.equal(row.isSelfOnly, true);
  return [isAlarm(row), gradeCall(row, levelZones(thresholds), false)?.title];
}

for (const ratingMode of ["SELF", "LEAD"] as const) {
  test(`sent self marks alone support grade comparison in ${ratingMode}`, async (t) => {
    const client = await training(t);
    const reviewId = await reviewOf(client, WAITING);
    await client.review.update({ where: { id: reviewId }, data: { reviewerId: null } });
    const where = { reviewId, side: "SELF" } as const;
    await client.rating.updateMany({ where, data: { value: 2 } });
    const { id } = await client.level.create({ data: { name: "Senior+", fromPoints: 850 } });
    const grade = await client.grade.create({
      data: { name: "Высокий", expectedLevelId: id, position: 1 },
    });
    const data = { ratingMode, gradeId: grade.id };
    await client.person.update({ where: { id: WAITING }, data });
    assert.deepEqual(await selfComparison(client), [
      true,
      "Навыки ниже грейда, пересмотрите грейд",
    ]);
    await client.level.update({ where: { id }, data: { name: "Middle" } });
    assert.deepEqual(await selfComparison(client), [false, "Грейд и навыки совпали"]);
    await client.rating.updateMany({ where, data: { sentAt: null } });
    assert.deepEqual(await selfComparison(client), [false, undefined]);
  });
}
