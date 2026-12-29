// Who may do what with a review.
import assert from "node:assert/strict";
import test from "node:test";

import type { PrismaClient } from "../../generated/client.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import type { SignedIn } from "../auth/session.ts";
import { TRAINING_ADMIN, TRAINING_LEAD } from "../training/training-people.ts";
import {
  FILLING,
  firstSkillOf,
  FOREIGN,
  person,
  refusal,
  reviewOf,
  training,
} from "./blind.fixtures.ts";
import { leadSheet, selfSheet } from "./sheets.ts";

const ADMIN = person(TRAINING_ADMIN.id, { isAdmin: true, isAssessed: false });
const STRANGER = person("maria-snegova");

function everyAction(
  client: PrismaClient,
  viewer: SignedIn,
  reviewId: string,
): readonly (() => Promise<unknown>)[] {
  const api = callerOf(client, viewer);
  const ratings = [{ skillId: "any", value: 3 }];
  return [
    () => api.saveOwn({ reviewId, ratings, expected: "initial", requestId: crypto.randomUUID() }),
    () => api.save({ reviewId, ratings }),
    () => api.send({ reviewId, skillIds: ["any"] }),
    () => api.recall({ reviewId }),
    () => api.fillPrevious({ reviewId, expected: "initial", requestId: crypto.randomUUID() }),
    () => leadSheet(client, viewer, reviewId),
  ];
}

test("nobody but the two sides writes, sends or takes back", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, FILLING);
  for (const viewer of [ADMIN, STRANGER]) {
    for (const action of everyAction(client, viewer, reviewId)) {
      assert.equal(await refusal(action()), FOREIGN);
    }
  }
  const guest = callerOf(client, null);
  assert.equal(await refusal(guest.send({ reviewId, skillIds: [] })), "UNAUTHORIZED");
});

/**
The whole refusal, not only its text.
*/
async function refusedAs(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    return JSON.stringify(
      error,
      Object.getOwnPropertyNames(error).filter((key) => key !== "stack"),
    );
  }
  return assert.fail("the action went through");
}

test("a foreign review and one that does not exist are refused alike", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, FILLING);
  const existing = everyAction(client, STRANGER, reviewId);
  const missing = everyAction(client, STRANGER, "no-such-review");
  for (const [index, action] of existing.entries()) {
    const other = missing[index];
    assert.ok(other !== undefined);
    assert.equal(await refusedAs(action()), await refusedAs(other()));
  }
});

test("an administrator who is assessed gets for their own review what anyone gets", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TRAINING_LEAD.id);
  const plain = person(TRAINING_LEAD.id);
  const admin = person(TRAINING_LEAD.id, { isAdmin: true });
  const skillId = await firstSkillOf(client, plain);
  await client.rating.create({
    data: { reviewId, skillId, side: "LEAD", value: 1, authorId: TRAINING_ADMIN.id },
  });
  assert.deepEqual(await selfSheet(client, admin), await selfSheet(client, plain));
  assert.equal(await refusal(leadSheet(client, admin, reviewId)), FOREIGN);
});
