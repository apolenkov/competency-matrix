// The blind rule: what a person may not see changes nothing in what they receive.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PastSending } from "../../contract/sheet.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import type { SignedIn } from "../auth/session.ts";
import { TRAINING_ADMIN } from "../training/training-people.ts";
import {
  ADMIN_LEAD,
  FILLING,
  LEAD,
  MARK,
  person,
  rateAs,
  ratedSkillOf,
  refusal,
  replaceSide,
  reviewOf,
  selfChanges,
  skillsForLead,
  TALKING,
  training,
  WAITING,
} from "./blind.fixtures.ts";
import { leadSheet, selfSheet } from "./sheets.ts";
import { dayAndTime } from "./wording.ts";

type Change = () => Promise<unknown>;

const MINUTE_MS = 60_000;
/**
No test here goes on for longer.
*/
const TEST_MINUTES = 15;

/**
The sends made while the test goes on have "now" for the time: only it may differ from round to round.
*/
function timeless({ at, skills }: PastSending): PastSending {
  const minutes = Array.from({ length: TEST_MINUTES }, (_, ago) =>
    dayAndTime(new Date(Date.now() - ago * MINUTE_MS)),
  );
  return { at: minutes.includes(at) ? "now" : at, skills };
}

/**
The sheet with the sends made since the start, each with its number of skills, and with the ones made before the
test as they are: each round of calls below adds its own.
*/
async function sheetSince<T extends { readonly sends: readonly PastSending[] }>(
  read: () => Promise<T | null>,
): Promise<() => Promise<unknown>> {
  const start = required((await read()) ?? undefined).sends.length;
  return async () => {
    const sheet = required((await read()) ?? undefined);
    const sends = sheet.sends.map((sending) => timeless(sending));
    const made = sends.slice(0, sends.length - start);
    return { ...sheet, sends: made, earlier: sends.filter(({ at }) => at !== "now") };
  };
}

/**
Everything the tech lead can ask for, from the refusals through sending and taking it back. It ends as it began:
drafts of the main skills, nothing sent.
*/
async function seenByLead(
  client: PrismaClient,
  viewer: SignedIn,
  reviewId: string,
): Promise<string> {
  const api = callerOf(client, viewer);
  const { main } = await skillsForLead(client, reviewId);
  const ratings = main.map((skillId) => ({ skillId, value: 1, note: "" }));
  const sheet = await sheetSince(() => leadSheet(client, viewer, reviewId));
  const send = () => api.send({ reviewId, skillIds: main });
  const seen: unknown[] = [
    await refusal(api.send({ reviewId, skillIds: [] })),
    await refusal(api.recall({ reviewId })),
    await refusal(
      api.fillPrevious({ reviewId, expected: "initial", requestId: crypto.randomUUID() }),
    ),
  ];
  await api.save({ reviewId, ratings });
  seen.push(await sheet());
  await send();
  seen.push(await sheet(), await refusal(api.save({ reviewId, ratings })), await refusal(send()));
  await api.recall({ reviewId });
  seen.push(await sheet());
  return JSON.stringify(seen);
}

test("the self-rating changes nothing for the tech lead, an administrator or not", async (t) => {
  for (const viewer of [LEAD, ADMIN_LEAD]) {
    const client = await training(t);
    const reviewId = await reviewOf(client, WAITING);
    const before = await seenByLead(client, viewer, reviewId);
    for (const change of selfChanges(client, reviewId)) {
      await change();
      const after = await seenByLead(client, viewer, reviewId);
      assert.equal(after, before);
      assert.ok(!after.includes(MARK));
    }
  }
});

/**
An employee cannot use reviewer actions, regardless of the reviewer’s answers.
*/
async function seenByEmployee(client: PrismaClient, reviewId: string): Promise<string> {
  const viewer = person(TALKING);
  const api = callerOf(client, viewer);
  const skillId = await ratedSkillOf(client, viewer);
  const ratings = [{ skillId, value: 1, note: "" }];
  const sheet = await sheetSince(() => selfSheet(client, viewer));
  const seen: unknown[] = [
    await sheet(),
    await refusal(leadSheet(client, viewer, reviewId)),
    await refusal(api.save({ reviewId, ratings })),
    await sheet(),
    await refusal(api.recall({ reviewId })),
    await refusal(api.send({ reviewId, skillIds: [] })),
  ];
  return JSON.stringify(seen);
}

function leadChanges(client: PrismaClient, reviewId: string): readonly Change[] {
  const where = { reviewId, side: "LEAD" } as const;
  return [
    () => replaceSide(client, reviewId, "LEAD"),
    () => client.rating.updateMany({ where, data: { sentAt: null } }),
    () => client.rating.updateMany({ where, data: { sentAt: new Date() } }),
    () => client.rating.deleteMany({ where }),
  ];
}

test("the rating of the tech lead changes nothing for the employee, the recall included", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  const before = await seenByEmployee(client, reviewId);
  for (const change of leadChanges(client, reviewId)) {
    await change();
    const after = await seenByEmployee(client, reviewId);
    assert.equal(after, before);
    assert.ok(!after.includes(MARK));
  }
});

/**
Repeated reads and rejected edits must not reveal reviewer activity.
*/
async function seenBeforeSending(client: PrismaClient, reviewId: string): Promise<string> {
  const viewer = person(FILLING);
  const api = callerOf(client, viewer);
  const own = required(await selfSheet(client, viewer));
  assert.ok(own.skills.some(({ value }) => value === null));
  const unknown = [{ skillId: "no-such-skill", value: 1 }];
  const refusals = [
    await refusal(
      api.saveOwn({
        reviewId,
        ratings: unknown,
        expected: "initial",
        requestId: crypto.randomUUID(),
      }),
    ),
    await refusal(api.send({ reviewId, skillIds: [] })),
    await refusal(api.recall({ reviewId })),
  ];
  return JSON.stringify([refusals, own]);
}

test("no step of the tech lead changes anything for an employee who has not sent", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, FILLING);
  const api = callerOf(client, LEAD);
  const { main, rest } = await skillsForLead(client, reviewId);
  const before = await seenBeforeSending(client, reviewId);
  const unchanged = async (): Promise<void> => {
    assert.equal(await seenBeforeSending(client, reviewId), before);
  };
  await rateAs(client, reviewId, main);
  await unchanged();
  await api.send({ reviewId, skillIds: main });
  await unchanged();
  const skillId = required(rest[0]);
  await api.save({ reviewId, ratings: [{ skillId, cannotRate: true, note: MARK }] });
  await unchanged();
  await api.send({ reviewId, skillIds: [skillId] });
  await unchanged();
});

test("a new tech lead does not see the self-rating, an administrator included", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  await client.review.update({ where: { id: reviewId }, data: { reviewerId: TRAINING_ADMIN.id } });
  const next = person(TRAINING_ADMIN.id, { isAdmin: true, isReviewer: true });
  await replaceSide(client, reviewId, "SELF");
  const sheet = await leadSheet(client, next, reviewId);
  assert.ok(sheet.skills.every((skill) => !("opened" in skill)));
  assert.ok(!JSON.stringify(sheet).includes(MARK));
});

test("a closed period refuses every action", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, WAITING);
  const { periodId } = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  await client.period.update({ where: { id: periodId }, data: { closedAt: new Date() } });
  const employee = callerOf(client, person(WAITING));
  const lead = callerOf(client, LEAD);
  const ratings = [{ skillId: "any", value: 1 }];
  const actions = [
    () => lead.save({ reviewId, ratings }),
    () => lead.send({ reviewId, skillIds: [] }),
    () => lead.recall({ reviewId }),
    () =>
      employee.saveOwn({ reviewId, ratings, expected: "initial", requestId: crypto.randomUUID() }),
    () => employee.fillPrevious({ reviewId, expected: "initial", requestId: crypto.randomUUID() }),
  ];
  for (const action of actions) assert.equal(await refusal(action()), "Итоги уже подведены");
  assert.equal(await selfSheet(client, person(WAITING)), null);
});
