// The training database has both teams, a free person, reviewers and every stage of the period.
import assert from "node:assert/strict";
import test from "node:test";

import { adminSheet } from "../admin/admin-sheet.ts";
import { openTestDatabase } from "../store/testing.fixtures.ts";
import { fillTraining } from "./fill.ts";
import { TRAINING_ADMIN, TRAINING_LEAD } from "./training-people.ts";

const ADMIN = { personId: TRAINING_ADMIN.id, isAdmin: true };

test("training has two teams, one free person, reviewers and all stages", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await fillTraining(client);
  const teams = await client.team.findMany({ orderBy: { name: "asc" } });
  assert.deepEqual(
    teams.map(({ name }) => name),
    ["Платформа", "Сервисы"],
  );
  const free = await client.person.findMany({
    where: { teamId: null, role: { not: null } },
    select: { id: true },
  });
  assert.deepEqual(
    free.map(({ id }) => id),
    ["pavel-roshchin"],
  );
  const { people } = await adminSheet(client, ADMIN, "read");
  const stages = new Set(people.map(({ stage }) => stage));
  for (const stage of ["filling", "waiting", "talking", "issued"] as const) {
    assert.ok(stages.has(stage), stage);
  }
  const results = await client.issuedResult.findMany({
    include: { review: { select: { personId: true, talkOpenedAt: true, agreement: true } } },
  });
  const issued = results
    .map(({ review }) => review.personId)
    .toSorted((a, b) => a.localeCompare(b, "en"));
  assert.deepEqual(issued, ["anna-berezova", "maria-snegova"]);
  assert.ok(
    results.every(
      ({ issuedById, review }) =>
        issuedById === TRAINING_ADMIN.id && review.talkOpenedAt !== null && review.agreement !== "",
    ),
  );
  const reviews = await client.review.findMany({
    where: { period: { closedAt: null } },
    select: { personId: true, reviewerId: true },
  });
  const reviewers = new Map(reviews.map(({ personId, reviewerId }) => [personId, reviewerId]));
  assert.equal(reviewers.get("olga-klyucheva"), TRAINING_LEAD.id);
  assert.equal(reviewers.get("pavel-roshchin"), null);
  assert.equal(reviewers.get(TRAINING_LEAD.id), TRAINING_ADMIN.id);
});
