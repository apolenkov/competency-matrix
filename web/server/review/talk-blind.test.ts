// The blind rule for the talk and the result: what a person may not see changes nothing in what they receive.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { canHostTalk } from "../../../src/logic/review/talk-host.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import type { SignedIn } from "../auth/session.ts";
import {
  ADMIN_LEAD,
  HOST,
  LEAD,
  MARK,
  person,
  refusal,
  replaceSide,
  reviewOf,
  selfChanges,
  talked,
  TALKING,
  training,
  WAITING,
} from "./blind.fixtures.ts";
import { groupSheet } from "./group-sheet.ts";
import { ownResultSheet, resultSheet } from "./result-sheet.ts";
import { leadSheet, selfSheet } from "./sheets.ts";
import { talkSheet } from "./talk-sheet.ts";

async function settled(work: Promise<unknown>): Promise<unknown> {
  try {
    return await work;
  } catch (error) {
    return error instanceof Error ? error.message : "unknown";
  }
}

/**
Every sheet and every refusal the person can get; the actions here are refused, so nothing changes on the way.
*/
async function everythingFor(
  client: PrismaClient,
  viewer: SignedIn,
  reviewId: string,
): Promise<string> {
  const api = callerOf(client, viewer);
  const skillId = "unknown";
  return JSON.stringify([
    await selfSheet(client, viewer),
    await settled(leadSheet(client, viewer, reviewId)),
    await groupSheet(client, viewer),
    await settled(talkSheet(client, viewer, reviewId)),
    await settled(resultSheet(client, viewer, reviewId)),
    await ownResultSheet(client, viewer),
    await settled(adminSheet(client, viewer, "read")),
    await settled(ratingsView(client, viewer, reviewId)),
    await refusal(api.correct({ reviewId, skillId, value: 1, reason: "Да" })),
    await refusal(api.ask({ reviewId, skillId, example: "Да" })),
    await refusal(api.save({ reviewId, ratings: [{ skillId, value: 1 }] })),
  ]);
}

/**
What the host does with the marks of the tech lead between the start of the talk and the issue.
*/
async function workOnMarks(client: PrismaClient, reviewId: string): Promise<void> {
  await replaceSide(client, reviewId, "LEAD");
  const host = callerOf(client, HOST);
  const { skills } = await leadSheet(client, LEAD, reviewId);
  const skill = required(skills.find(({ value }) => value !== null && value < 3));
  await host.saveAgreement({ reviewId, agreement: MARK });
  await host.requestCorrection({ reviewId, skillId: skill.id, reason: MARK });
  const change = { reviewId, skillId: skill.id, value: 3 as const, reason: MARK };
  await callerOf(client, LEAD).correct(change);
}

for (const isAdmin of [false, true]) {
  const who = isAdmin ? "an administrator who is assessed" : "the employee";
  test(`before the issue ${who} gets nothing of the tech lead, on any sheet or refusal`, async (t) => {
    const client = await training(t);
    const viewer = person(TALKING, { isAdmin });
    const reviewId = await talked(client);
    // The first look of an administrator adds an entry to the journal; the next ones within an hour do not.
    await everythingFor(client, viewer, reviewId);
    const before = await everythingFor(client, viewer, reviewId);
    await workOnMarks(client, reviewId);
    const after = await everythingFor(client, viewer, reviewId);
    assert.equal(after, before);
    assert.ok(!after.includes(MARK));
  });
}

for (const viewer of [LEAD, ADMIN_LEAD]) {
  const who = viewer.isAdmin ? "a tech lead with administrator rights" : "the tech lead";
  test(`the self-rating changes nothing for ${who} on any sheet`, async (t) => {
    const client = await training(t);
    const reviewId = await reviewOf(client, WAITING);
    await everythingFor(client, viewer, reviewId);
    const before = await everythingFor(client, viewer, reviewId);
    for (const change of selfChanges(client, reviewId)) {
      await change();
      assert.equal(await everythingFor(client, viewer, reviewId), before);
    }
  });
}

/**
The sheets of the tech lead without the one thing the talk changes: nothing can be taken back.
*/
async function marksOf(client: PrismaClient, reviewId: string): Promise<string> {
  const sheet = await leadSheet(client, LEAD, reviewId);
  return JSON.stringify([{ ...sheet, canRecall: false }, await groupSheet(client, LEAD)]);
}

test("after the talk and the issue the tech lead gets the self-rating only as the host", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  const before = await marksOf(client, reviewId);
  await talked(client);
  assert.equal(await marksOf(client, reviewId), before);
  const talking = await everythingFor(client, LEAD, reviewId);
  await callerOf(client, HOST).issue({ reviewId });
  const issued = await everythingFor(client, LEAD, reviewId);
  await replaceSide(client, reviewId, "SELF");
  const changed = await everythingFor(client, LEAD, reviewId);
  // Only a tech lead whom the rule gives the talk would see the change.
  assert.equal(changed !== issued, canHostTalk(LEAD, "reviewer"));
  assert.ok(!(talking + issued).includes(MARK));
});

for (const isAdmin of [false, true]) {
  const who = isAdmin ? "an administrator who is assessed" : "the employee";
  test(`after the issue ${who} does not learn that the tech lead was asked to correct`, async (t) => {
    const client = await training(t);
    const viewer = person(TALKING, { isAdmin });
    const reviewId = await talked(client);
    const host = callerOf(client, HOST);
    await host.issue({ reviewId });
    await everythingFor(client, viewer, reviewId);
    const before = await everythingFor(client, viewer, reviewId);
    const { skills } = await leadSheet(client, LEAD, reviewId);
    const skillId = required(skills.find(({ value }) => value !== null)?.id);
    await host.requestCorrection({ reviewId, skillId, reason: MARK });
    assert.equal(await everythingFor(client, viewer, reviewId), before);
  });
}

test("an administrator who checks a person reads them only after answering every skill", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, WAITING);
  const held = "Сначала отправьте свои оценки по всем навыкам";
  const api = callerOf(client, ADMIN_LEAD);
  assert.equal(await refusal(api.openTalk({ reviewId })), held);
  assert.equal(await refusal(talkSheet(client, ADMIN_LEAD, reviewId)), held);
  assert.equal(await refusal(ratingsView(client, ADMIN_LEAD, reviewId)), held);
  const rowOf = async (): Promise<unknown> => {
    const { people } = await adminSheet(client, ADMIN_LEAD, "read");
    const row = required(people.find((each) => each.reviewId === reviewId));
    return [row.stage, row.filled, row.points, row.lastMove];
  };
  assert.deepEqual(await rowOf(), [null, null, null, ""]);
  const { skills } = await leadSheet(client, LEAD, reviewId);
  const skillIds = skills.map(({ id }) => id);
  await api.save({ reviewId, ratings: skillIds.map((skillId) => ({ skillId, value: 1 })) });
  await api.send({ reviewId, skillIds });
  const view = await ratingsView(client, ADMIN_LEAD, reviewId);
  assert.ok(view.skills.every(({ self }) => self !== null));
  await api.openTalk({ reviewId });
});
