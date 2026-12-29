import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { matchRoles } from "../../../src/logic/review/role-match.ts";
import { scoreOf } from "../../../src/logic/review/score.ts";
import type { PrismaClient, Side } from "../../generated/client.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { effectiveMarks, roleScoresOf } from "../person/score.ts";
import { type PeriodCatalog, readCatalog } from "../store/catalog.ts";
import { currentCatalog, roleCatalog } from "../store/current-catalog.ts";
import { lastResult } from "../store/results.ts";
import { openReview } from "../store/reviews.ts";
import {
  ADMIN,
  FILLING,
  LEAD,
  person,
  refusal,
  reviewOf,
  talked,
  TALKING,
  training,
} from "./blind.fixtures.ts";
import { groupSheet } from "./group-sheet.ts";
import { readCatalogPairs, type WeighedPair } from "./pairs.ts";
import { leadSheet, selfSheet } from "./sheets.ts";

test("all sheets show optional rows but group progress counts the role", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, FILLING);
  const expected = currentCatalog().skills.map(({ id }) => id);
  const own = required(await selfSheet(client, person(FILLING)));
  const lead = await leadSheet(client, LEAD, reviewId);
  const admin = await callerOf(client, ADMIN).adminSheetOf({ personId: FILLING });
  for (const sheet of [own, lead, admin])
    assert.deepEqual(
      sheet.skills.map(({ id }) => id),
      expected,
    );
  const group = required(await groupSheet(client, LEAD));
  assert.equal(
    required(group.people.find((row) => row.reviewId === reviewId)).answered.total,
    own.skills.filter((skill) => !skill.isOptional).length,
  );
});

test("a skill added by an administrator joins only the next sheet", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const roles = await api.roles();
  const roleId = required(roles[0]).id;
  const view = await api.role({ roleId });
  assert.equal(view.topics.flatMap(({ skills }) => skills).length, roleCatalog().skills.length);
  const name = "Навык администратора";
  await api.saveSkill({ name, about: "", stageId: required(view.topics[0]).id });
  const skill = await client.skill.findFirstOrThrow({ where: { name } });
  const isVisible = async (): Promise<boolean> => {
    const sheet = required(await selfSheet(client, person(FILLING)));
    return sheet.skills.some(({ id }) => id === skill.id);
  };
  const before = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  await api.setNeed({ roleId, skillId: skill.id, need: 3 });
  assert.equal(await isVisible(), false);
  await api.closePeriod({ periodId: before.id });
  await api.openPeriod();
  assert.equal(await isVisible(), true);
  const closed = await client.period.findUniqueOrThrow({ where: { id: before.id } });
  assert.deepEqual(closed.catalog, before.catalog);
});

function scores(snapshot: PeriodCatalog, pairs: readonly WeighedPair[]) {
  const marks = effectiveMarks(pairs);
  return {
    scores: roleScoresOf(snapshot, marks),
    matches: matchRoles({ ...snapshot, minimums: snapshot.roleMinimums, marks }),
  };
}

test("every training review keeps all scores, levels and role matches across both periods", async (t) => {
  const client = await training(t);
  const results = () => client.issuedResult.findMany({ orderBy: { id: "asc" } });
  const issued = await results();
  assert.ok(issued.length > 0);
  const reviews = await client.review.findMany({ include: { period: true } });
  assert.equal(new Set(reviews.map(({ periodId }) => periodId)).size, 2);
  for (const row of reviews) {
    const full = readCatalog(row.period.catalog);
    const review = await openReview(client, row.id);
    const pairs = await readCatalogPairs(client, ADMIN, review);
    const ids = review.sheetIds;
    const skills = full.skills.filter(({ id }) => ids.has(id));
    const answers = pairs.filter(({ id }) => ids.has(id));
    assert.equal(skills.length, currentCatalog().skills.length);
    const result = await lastResult(client, row.id);
    if (result !== null) {
      const basis = { ...full, skills, role: review.role };
      assert.deepEqual(scoreOf(basis, answers), result.content.score);
    }
    assert.deepEqual(scores({ ...full, skills }, answers), scores(full, pairs), row.id);
  }
  assert.deepEqual(await results(), issued);
});

const excluded = "Этот навык не входит в анкету периода";

async function excludeFromPeriod(client: PrismaClient): Promise<string> {
  const period = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  const catalog = readCatalog(period.catalog);
  const skill = required(catalog.skills[0]);
  skill.weights.fill(0);
  await client.period.update({ where: { id: period.id }, data: { catalog } });
  return skill.id;
}

test("a zero-weight skill cannot be saved or sent by any author", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, FILLING);
  const skillId = await excludeFromPeriod(client);
  const rating = { reviewId, ratings: [{ skillId, value: 1 }] };
  const batch = { reviewId, skillIds: [skillId] };
  const employee = callerOf(client, person(FILLING));
  const save = employee.saveOwn({ ...rating, expected: "initial", requestId: crypto.randomUUID() });
  assert.equal(await refusal(save), excluded);
  const reviewer = callerOf(client, LEAD);
  assert.equal(await refusal(reviewer.save(rating)), excluded);
  assert.equal(await refusal(reviewer.send(batch)), excluded);
  const api = callerOf(client, ADMIN);
  assert.equal(await refusal(api.adminSave(rating)), excluded);
  assert.equal(await refusal(api.adminSend(batch)), excluded);
});

test("excluded answers stay intact through copying and editing the active sheet", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, FILLING);
  const skillId = await excludeFromPeriod(client);
  const api = callerOf(client, person(FILLING));
  const previous = await client.review.findFirstOrThrow({
    where: { personId: FILLING, period: { closedAt: { not: null } } },
  });
  const side: Side = "SELF";
  const base = { side, skillId, value: 3, authorId: FILLING };
  await client.rating.deleteMany({ where: { reviewId: previous.id } });
  await client.rating.create({ data: { ...base, reviewId: previous.id, sentAt: new Date() } });
  const own = required(await selfSheet(client, person(FILLING)));
  assert.equal(own.canTakePrevious, false);
  const { ids: copiedIds } = await api.fillPrevious({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
  });
  assert.deepEqual(copiedIds, []);
  const where = { reviewId, skillId, side };
  const old = await client.rating.upsert({
    where: { reviewId_skillId_side: where },
    create: { ...base, reviewId },
    update: { value: 3 },
  });
  const active = required(own.skills.find((row) => !row.isOptional));
  const saved = await api.saveOwn({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
    ratings: [{ skillId: active.id, value: 0 }],
  });
  assert.deepEqual(await client.rating.findFirstOrThrow({ where }), old);
  await api.saveOwn({
    reviewId,
    expected: saved.revisionId,
    requestId: crypto.randomUUID(),
    ratings: [{ skillId: active.id, value: null }],
  });
  assert.deepEqual(await client.rating.findFirstOrThrow({ where }), old);
});

test("an old admin draft on a zero-weight skill stays stored and cannot block issue", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  const skillId = await excludeFromPeriod(client);
  const api = callerOf(client, ADMIN);
  const side: Side = "ADMIN";
  const data = {
    reviewId,
    skillId,
    authorId: ADMIN.personId,
    side,
    value: 2,
  };
  const draft = await client.rating.create({ data });
  const sheet = await api.adminSheetOf({ personId: TALKING });
  assert.deepEqual(sheet.administrator?.unsent, []);
  await api.issue({ reviewId });
  assert.deepEqual(await client.rating.findFirstOrThrow({ where: data }), draft);
});
