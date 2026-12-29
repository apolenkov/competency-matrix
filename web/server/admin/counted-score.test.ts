// Points already counted stay: a change of the needed marks moves the weights of the next period only.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { effectiveMarks, roleScoresOf } from "../person/score.ts";
import { ADMIN, person, reviewOf, TALKING, training } from "../review/blind.fixtures.ts";
import { readCatalogPairs } from "../review/pairs.ts";
import { resultSheet } from "../review/result-sheet.ts";
import { lockReview } from "../store/reviews.ts";
import { storedCatalog } from "../store/stored-catalog.ts";
import { adminSheet } from "./admin-sheet.ts";
import { ratingsView } from "./ratings-view.ts";

const ISSUED = "anna-berezova";

/**
The points of every role of a review, counted from the catalogue its period keeps.
*/
function pointsOf(client: PrismaClient, reviewId: string): Promise<unknown> {
  return client.$transaction(async (store) => {
    const review = await lockReview(store, reviewId);
    const marks = effectiveMarks(await readCatalogPairs(store, ADMIN, review));
    return roleScoresOf(review.catalog, marks);
  });
}

async function openPoints(client: PrismaClient, reviewId: string): Promise<unknown> {
  const { people } = await adminSheet(client, ADMIN, "read");
  const { roleScores } = await ratingsView(client, ADMIN, reviewId);
  const { score, skills } = await resultSheet(client, ADMIN, reviewId);
  return {
    list: people.map(({ personId, points, level }) => ({ personId, points, level })),
    analysis: roleScores,
    issued: { score, skills },
    counted: await pointsOf(client, reviewId),
  };
}

/**
Every needed mark of the role turns round: the needed ones go, the others become the highest.
*/
async function turnNeeds(client: PrismaClient, roleName: string): Promise<void> {
  const api = callerOf(client, ADMIN);
  const roles = await api.roles();
  const roleId = required(roles.find(({ name }) => name === roleName)).id;
  const { topics } = await api.role({ roleId });
  const skills = topics.flatMap((topic) => topic.skills);
  const needed = skills.find(({ need }) => need > 0);
  const spare = required(skills[1]);
  await api.setNeed({ roleId, skillId: required(needed).id, need: 0 });
  await api.setNeed({ roleId, skillId: spare.id, need: 2 });
}

test("a new needed mark leaves the points of the open and of a closed period", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, ISSUED);
  const { role } = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  const past = await client.review.findFirstOrThrow({
    where: { personId: ISSUED, period: { closedAt: { not: null } } },
  });
  const catalog = await client.$transaction((store) => storedCatalog(store));
  const open = await openPoints(client, reviewId);
  const closed = await pointsOf(client, past.id);

  await turnNeeds(client, role);
  // The change did reach the weights the next period takes.
  assert.notDeepEqual(await client.$transaction((store) => storedCatalog(store)), catalog);
  assert.deepEqual(await openPoints(client, reviewId), open);
  assert.deepEqual(await pointsOf(client, past.id), closed);

  const period = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  const api = callerOf(client, ADMIN);
  await api.closePeriod({ periodId: period.id });
  await api.openPeriod();
  const { score, skills } = await resultSheet(client, ADMIN, reviewId);
  assert.deepEqual({ score, skills }, (open as { readonly issued: unknown }).issued);
  assert.deepEqual(
    await pointsOf(client, reviewId),
    (open as { readonly counted: unknown }).counted,
  );
  assert.deepEqual(await pointsOf(client, past.id), closed);
});

test("analysis lists the assigned and qualifying roles in descending order", async (t) => {
  const client = await training(t);
  const { people } = await adminSheet(client, ADMIN, "analysis");
  const row = required(people.find(({ personId }) => personId === ISSUED));
  const { roleScores } = await ratingsView(client, ADMIN, row.reviewId);
  const matches = required(row.matches);
  assert.ok(matches.some(({ roleName }) => roleName === row.roleName));
  for (const score of roleScores) {
    const listed = matches.find(({ roleName }) => roleName === score.roleName);
    assert.equal(
      listed !== undefined,
      score.meetsMinimum === true || score.roleName === row.roleName,
    );
    if (listed !== undefined) assert.deepEqual({ ...score, ...listed }, score);
  }
  const shares = matches.map(({ percentage }) => percentage ?? -1);
  assert.deepEqual(
    shares,
    shares.toSorted((a, b) => b - a),
  );
  assert.ok(people.every((person) => person.points !== null || person.matches === undefined));
});

test("only one training review has a senior product and its owner cannot see it", async (t) => {
  const client = await training(t);
  const { people } = await adminSheet(client, ADMIN, "analysis");
  const seniors = people.filter((row) => row.seniorProducts?.length);
  assert.deepEqual(
    seniors.map((row) => [row.personId, row.seniorProducts]),
    [[TALKING, ["Book search"]]],
  );
  const owner = person(TALKING, { isAdmin: true });
  const own = await adminSheet(client, owner, "analysis");
  const hidden = required(own.people.find((row) => row.personId === TALKING));
  assert.equal(hidden.points, null);
  assert.equal(hidden.seniorProducts, undefined);
});

test("contributions and the gap add up to each skill weight", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, ISSUED);
  const review = await client.$transaction((store) => lockReview(store, reviewId));
  const { contributions } = await ratingsView(client, ADMIN, reviewId);
  assert.ok(contributions.length > 0);
  const weights = new Map(
    review.catalog.skills.map(({ id, weights }) => [id, weights[review.role]]),
  );
  for (const entry of contributions) {
    assert.equal(entry.missing, required(weights.get(entry.id)) - entry.points);
  }
});
