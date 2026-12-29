import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { mainSkills } from "../../../src/logic/review/main-skills.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { NOT_ADMIN } from "../admin/work.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  LEAD,
  person,
  refusal,
  reviewOf,
  shortCourse,
  TALKING,
  training,
  WAITING,
  watched,
} from "../review/blind.fixtures.ts";
import { leadSheet, selfSheet } from "../review/sheets.ts";
import { readCatalog, roleIndex } from "../store/catalog.ts";
import { peopleList } from "./people-list.ts";

test("an employee receives neither the list nor lead marks or calculated levels", async (t) => {
  const client = await training(t);
  const viewer = person(TALKING);
  const api = callerOf(client, viewer);
  assert.equal(await refusal(api.people()), NOT_ADMIN);
  const card = await api.myCard();
  assert.deepEqual(
    Object.keys(card).toSorted((a, b) => a.localeCompare(b)),
    ["email", "grade", "jobTitle", "lead", "name", "team"],
  );
  assert.doesNotMatch(
    JSON.stringify(await selfSheet(client, viewer)),
    /"(?:lead|leadNote|roles|level|missing|nextLevel|points)":/u,
  );
});

test("a lead receives neither the list nor self marks or role details", async (t) => {
  const client = await training(t);
  const api = callerOf(client, LEAD);
  assert.equal(await refusal(api.people()), NOT_ADMIN);
  const card = await api.leadPerson({ personId: TALKING });
  const sheet = await leadSheet(client, LEAD, await reviewOf(client, TALKING));
  assert.doesNotMatch(
    JSON.stringify([card, sheet]),
    /"(?:self|selfNote|roles|level|missing|nextLevel|points)":/u,
  );
});

test("the administrator gets the score table levels and growth without raw answers in one batch", async (t) => {
  const client = await training(t);
  const spy = watched(client);
  const { rows } = await callerOf(spy.client, ADMIN).people();
  assert.doesNotMatch(
    JSON.stringify(rows),
    /"(?:self|leadNote|selfNote|value|authorId|sentAt|weight)":/u,
  );
  assert.equal(spy.calls.filter((call) => call.model === "Rating").length, 3);
  assert.equal(spy.calls.filter((call) => call.model === "Review").length, 1);
  const waiting = required(rows.find((row) => row.personId === WAITING));
  assert.equal(waiting.assessed, false);
  assert.ok(
    waiting.roles.length > 0 &&
      waiting.roles.every(
        (role) => role.level === null && role.points === null && role.missing === null,
      ),
  );
  const rated = required(rows.find((row) => row.personId === TALKING));
  assert.equal(rated.assessed, true);
  assert.equal(rated.lead?.id, LEAD.personId);
  const { roleScores } = await ratingsView(client, ADMIN, required(rated.reviewId));
  assert.ok(rated.roles.length > 1);
  for (const role of rated.roles) {
    const score = required(roleScores.find((other) => other.roleName === role.name));
    assert.equal(role.catalogIndex, roleScores.indexOf(score));
    assert.equal(role.level, score.level);
    assert.equal(role.points, role.level === null ? null : score.points);
  }
  assert.ok(
    rows.some((row) => row.roles.some((role) => role.nextLevel !== null && role.skills.length > 0)),
  );
});

test("no computed fields or value query for one's own or a blind check", async (t) => {
  const client = await training(t);
  const id = await reviewOf(client, WAITING);
  for (const viewer of [ADMIN_LEAD, person(WAITING, { isAdmin: true })]) {
    const spy = watched(client);
    const { rows } = await callerOf(spy.client, viewer).people();
    const row = required(rows.find((entry) => entry.personId === WAITING));
    assert.deepEqual(
      [row.state, row.roles, row.reviewId, row.assessed],
      ["hidden", [], null, null],
    );
    const reads = spy.calls.filter(
      (call) => call.model === "Rating" && JSON.stringify(call.args).includes('"value":true'),
    );
    assert.ok(reads.every((call) => !JSON.stringify(call.args).includes(id)));
  }
});

test("period names and minimums apply, a manual role survives an empty match", async (t) => {
  const client = await training(t);
  const period = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  const catalog = readCatalog(period.catalog);
  const levelNames = ["Первый", "Второй", "Третий", "Четвёртый"];
  const roleMinimums = catalog.roles.map(() => 100);
  await client.period.update({
    where: { id: period.id },
    data: { catalog: { ...catalog, roleMinimums, levelNames } },
  });
  const roles = async () => {
    const { rows } = await callerOf(client, ADMIN).people();
    return required(rows.find((row) => row.personId === TALKING)).roles;
  };
  const fallback = await roles();
  const { role: manualRole } = await client.review.findUniqueOrThrow({
    where: { id: await reviewOf(client, TALKING) },
  });
  await client.person.update({ where: { id: TALKING }, data: { manualRole } });
  const result = await roles();
  assert.deepEqual(fallback, result);
  assert.deepEqual(
    result.map((row) => row.name),
    [manualRole],
  );
  assert.ok(levelNames.includes(required(result[0]?.level)));
});

test("summary uses the same people and counts without reading values or recording a look", async (t) => {
  const client = await training(t);
  const spy = watched(client);
  const summary = await peopleList(spy.client, ADMIN, "summary");
  assert.ok(summary.rows.every((row) => row.roles.length === 0));
  assert.ok(
    spy.calls.every(
      (call) => call.model !== "Rating" || !JSON.stringify(call.args).includes('"value":true'),
    ),
  );
  assert.equal(await client.selfRead.count(), 0);
  const list = await peopleList(client, ADMIN);
  assert.deepEqual(
    summary.rows,
    list.rows.map((row) => ({ ...row, roles: [], sides: null })),
  );
});

test("a rated person with no matches keeps the review role even at zero points", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  const { period, role } = await client.review.findUniqueOrThrow({
    where: { id: reviewId },
    include: { period: true },
  });
  const catalog = readCatalog(period.catalog);
  const { skills } = catalog;
  const column = roleIndex(catalog, role);
  await client.rating.updateMany({ where: { reviewId }, data: { value: 0, cannotRate: false } });
  const { rows } = await callerOf(client, ADMIN).people();
  const row = required(rows.find((item) => item.personId === TALKING));
  assert.equal(row.assessed, true);
  assert.deepEqual(
    row.roles.map((entry) => entry.name),
    [role],
  );
  const { roleScores } = await ratingsView(client, ADMIN, reviewId);
  assert.equal(row.roles[0]?.level, required(roleScores[column]).level);
  const skillId = required(mainSkills(skills, column)[0]).id;
  await client.rating.deleteMany({ where: { reviewId, side: "LEAD", skillId } });
  const after = await callerOf(client, ADMIN).people();
  const draft = required(after.rows.find((item) => item.personId === TALKING));
  assert.equal(draft.assessed, false);
  assert.deepEqual([draft.sides?.ownPoints, draft.sides?.leadPoints], [null, null]);
  assert.equal(draft.roles[0]?.name, role);
  assert.equal(draft.roles[0].reason, "ждёт оценки лида");
});

for (const isOwn of [true, false]) {
  test(
    "protected rated review " +
      (isOwn ? "of the administrator" : "with only main answers from the administrator"),
    async (t) => {
      const client = await training(t);
      const personId = isOwn ? TALKING : WAITING;
      const viewer = isOwn ? person(TALKING, { isAdmin: true }) : ADMIN_LEAD;
      const reviewId = await reviewOf(client, personId);
      if (!isOwn) {
        const { main, rest } = await shortCourse(client);
        assert.ok(main.length > 0 && rest.length > 0);
      }
      const spy = watched(client);
      const { rows } = await callerOf(spy.client, viewer).people();
      const row = required(rows.find((item) => item.personId === personId));
      assert.deepEqual(
        [row.state, row.assessed, row.reviewId, row.roles],
        ["hidden", null, null, []],
      );
      const reads = spy.calls.filter(
        (call) => call.model === "Rating" && JSON.stringify(call.args).includes('"value":true'),
      );
      assert.ok(reads.length > 0);
      assert.equal(
        reads.some((call) => JSON.stringify(call.args).includes(reviewId)),
        false,
        "protected id reached the query for marks",
      );
      assert.equal(
        await client.selfRead.count({ where: { reviewId, readerId: viewer.personId } }),
        0,
      );
    },
  );
}
