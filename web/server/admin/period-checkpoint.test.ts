import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { peopleList } from "../people-list/people-list.ts";
import { ADMIN, FILLING, LEAD, person, training } from "../review/blind.fixtures.ts";
import { ownSheetWithHistory } from "../review/sheet-journal.ts";
import { NOT_ADMIN } from "./work.ts";

test("taking a checkpoint leaves the sheet editable and later edits cannot change the checkpoint", async (t) => {
  const client = await training(t);
  const viewer = person(FILLING);
  const api = callerOf(client, viewer);
  const admin = callerOf(client, ADMIN);
  const { sheet, expected } = required(await ownSheetWithHistory(client, viewer));
  const reviewId = sheet.reviewId;
  const skillId = required(sheet.skills[0]).id;
  const { periodId } = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  const before = await api.saveOwn({
    reviewId,
    expected,
    requestId: randomUUID(),
    ratings: [{ skillId, note: "before snapshot" }],
  });
  await assert.rejects(callerOf(client, LEAD).checkpointPeriod({ periodId }), {
    message: NOT_ADMIN,
  });
  await assert.rejects(admin.checkpointPeriod({ periodId: "missing" }), /изменился/u);
  const result = await admin.checkpointPeriod({ periodId });
  assert.deepEqual(
    Object.keys(result).toSorted((a, b) => a.localeCompare(b)),
    ["at", "id"],
  );
  const read = () => client.periodCheckpoint.findUniqueOrThrow({ where: { id: result.id } });
  const dashboard = async () => {
    const summary = await peopleList(client, ADMIN, "summary");
    return required(required(summary.period).checkpoint);
  };
  const first = await dashboard();
  assert.equal(first.at, result.at);
  assert.equal(first.count, 1);
  const captured = await read();
  assert.ok(JSON.stringify(captured.snapshot).includes("before snapshot"));
  await api.saveOwn({
    reviewId,
    expected: before.revisionId,
    requestId: randomUUID(),
    ratings: [{ skillId, note: "after snapshot" }],
  });
  assert.deepEqual(await read(), captured);
  await assert.rejects(
    client.periodCheckpoint.delete({ where: { id: result.id } }),
    /written once/u,
  );
  const current = await client.period.findUniqueOrThrow({ where: { id: periodId } });
  assert.equal(current.closedAt, null);
  const next = await admin.checkpointPeriod({ periodId });
  assert.notEqual(next.id, result.id);
  assert.equal(await client.periodCheckpoint.count(), 2);
  const second = await dashboard();
  assert.equal(second.count, 2);
});

test("personal edits after issue leave both the result and the answers used for it alone", async (t) => {
  const client = await training(t);
  const issued = await client.issuedResult.findFirstOrThrow({
    where: { review: { period: { closedAt: null } } },
    include: { review: true },
  });
  const viewer = person(issued.review.personId);
  const { sheet, expected } = required(await ownSheetWithHistory(client, viewer));
  const skillId = required(sheet.skills[0]).id;
  const where = { reviewId: sheet.reviewId };
  const before = await client.rating.findMany({ where });
  await callerOf(client, viewer).saveOwn({
    ...where,
    expected,
    requestId: randomUUID(),
    ratings: [{ skillId, note: "later" }],
  });
  assert.equal(required(await ownSheetWithHistory(client, viewer)).sheet.skills[0]?.note, "later");
  assert.deepEqual(await client.rating.findMany({ where }), before);
  const current = required(await ownSheetWithHistory(client, viewer));
  await callerOf(client, viewer).restoreOwn({
    ...where,
    expected: current.expected,
    revisionId: required(current.revisions.at(-1)).id,
    confirmed: true,
    requestId: randomUUID(),
  });
  assert.deepEqual(required(await ownSheetWithHistory(client, viewer)).sheet.skills, sheet.skills);
  assert.deepEqual(await client.rating.findMany({ where }), before);
  const unchanged = await client.issuedResult.findUniqueOrThrow({ where: { id: issued.id } });
  assert.deepEqual(unchanged.content, issued.content);
});
