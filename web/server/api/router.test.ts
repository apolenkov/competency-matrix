import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import type { SignedIn } from "../auth/session.ts";
import { openTestDatabase } from "../store/testing.fixtures.ts";
import { fillTraining } from "../training/fill.ts";
import { TRAINING_LEAD } from "../training/training-people.ts";
import { callerOf } from "./caller.fixtures.ts";
import { appRouter } from "./router.ts";

const EMPLOYEE = "denis-polyansky";

function person(personId: string): SignedIn {
  return { personId, name: "", isAdmin: false, isAssessed: true, isReviewer: false };
}

async function stored(client: PrismaClient): Promise<string> {
  const rows = await client.rating.findMany({
    orderBy: [{ reviewId: "asc" }, { skillId: "asc" }, { side: "asc" }],
  });
  return JSON.stringify(rows);
}

async function actionsOf(
  api: ReturnType<typeof appRouter.createCaller>,
  client: PrismaClient,
): Promise<readonly (() => Promise<unknown>)[]> {
  const { id: reviewId, ratings } = required(
    await client.review.findFirst({
      where: { personId: EMPLOYEE, period: { closedAt: null } },
      select: { id: true, ratings: { where: { side: "SELF" }, take: 1 } },
    }),
  );
  const skillId = required(ratings[0]?.skillId);
  return [
    () =>
      api.saveOwn({
        reviewId,
        expected: "initial",
        requestId: crypto.randomUUID(),
        ratings: [{ skillId, value: 3 }],
      }),
    () => api.save({ reviewId, ratings: [{ skillId, value: 3 }] }),
    () => api.fillPrevious({ reviewId, expected: "initial", requestId: crypto.randomUUID() }),
    () => api.send({ reviewId, skillIds: [] }),
    () => api.recall({ reviewId }),
  ];
}

test("a page opened under another sign-in writes nothing", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await fillTraining(client);
  const before = await stored(client);
  // The tech lead has rights to this review, so only the check of the page stops the writing.
  const lead = person(TRAINING_LEAD.id);
  for (const pageOwner of [EMPLOYEE, null]) {
    const api = appRouter.createCaller({ client, viewer: lead, pageOwner });
    const actions = await actionsOf(api, client);
    for (const action of actions) {
      await assert.rejects(action(), { code: "UNAUTHORIZED" });
    }
  }
  assert.equal(await stored(client), before);

  const own = await actionsOf(callerOf(client, person(EMPLOYEE)), client);
  const saveOwn = required(own[0]);
  await saveOwn();
  const reviewerOnly = [required(own[1]), ...own.slice(3)];
  for (const action of reviewerOnly) {
    await assert.rejects(action(), /Такой оценки нет или она вам не видна/u);
  }
  assert.notEqual(await stored(client), before);
});
