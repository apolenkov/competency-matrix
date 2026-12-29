import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../src/logic/required.ts";
import { adminSheet } from "../server/admin/admin-sheet.ts";
import { ratingsView } from "../server/admin/ratings-view.ts";
import { callerOf } from "../server/api/caller.fixtures.ts";
import { peopleList } from "../server/people-list/people-list.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  person,
  shortCourse,
  training,
  WAITING,
} from "../server/review/blind.fixtures.ts";
import { selfSheet } from "../server/review/sheets.ts";
import { countedRows, memberWay } from "../ui/admin/dashboard-model.ts";
import { unratedPeople, waitingPeople } from "../ui/admin/waiting-people.ts";
import { countText } from "../ui/people/grouping.ts";

type Client = Awaited<ReturnType<typeof training>>;

async function listed(client: Client, viewer = ADMIN, isSummary = false) {
  const { rows } = await peopleList(client, viewer, isSummary ? "summary" : "roles");
  return required(rows.find(({ personId }) => personId === WAITING));
}

async function clearMark(client: Client, reviewId: string) {
  const viewer = person(WAITING);
  const own = required(await selfSheet(client, viewer));
  const skill = required(own.skills.find((row) => !row.isOptional && row.value !== null));
  const self = callerOf(client, viewer);
  const draft = await self.saveOwn({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
    ratings: [{ skillId: skill.id, value: null }],
  });
  return () =>
    self.saveOwn({
      reviewId,
      expected: draft.revisionId,
      requestId: crypto.randomUUID(),
      ratings: [{ skillId: skill.id, value: skill.value }],
    });
}

test("clearing a self-rating removes scores until it is complete again", async (t) => {
  const client = await training(t);
  const { reviewId } = await shortCourse(client);

  const before = await listed(client);
  const hidden = await listed(client, ADMIN_LEAD);
  const restore = await clearMark(client, reviewId);
  assert.deepEqual(await listed(client, ADMIN_LEAD), hidden);
  const row = await listed(client);
  const { people } = await adminSheet(client, ADMIN, "analysis");
  const head = required(people.find((entry) => entry.reviewId === reviewId));
  assert.deepEqual([head.stage, head.points, head.level], ["filling", null, null]);
  assert.equal(head.pendingReason, "самооценка в работе");
  const role = required(row.roles[0]);
  assert.deepEqual([role.reason, role.points, role.level], [head.pendingReason, null, null]);
  assert.equal(row.assessed, false);
  assert.deepEqual([row.sides?.ownPoints, row.sides?.leadPoints], [null, null]);
  const view = await ratingsView(client, ADMIN, reviewId);
  assert.deepEqual(view.roleScores, []);
  await restore();
  assert.deepEqual(await listed(client), before);
});

test("the dashboard counts a recalled sheet as unfinished without asking the lead again", async (t) => {
  const client = await training(t);
  const { reviewId } = await shortCourse(client);
  await clearMark(client, reviewId);
  const row = await listed(client, ADMIN, true);
  const viewer = ADMIN.personId;
  assert.equal(countText(countedRows([row], viewer)), "Оценены 0 из 1");
  assert.deepEqual(unratedPeople([row], viewer), [row]);
  assert.deepEqual(waitingPeople([row], viewer), []);
  assert.equal(memberWay(row, viewer).action, "Анализ");
  assert.equal(row.pendingReason, "самооценка в работе");
  assert.equal(row.isLeadSent, true);
});
