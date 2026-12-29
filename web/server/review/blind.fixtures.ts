import assert from "node:assert/strict";
import type { TestContext } from "node:test";

import { required } from "../../../src/logic/required.ts";
import { relationTo } from "../../../src/logic/review/access.ts";
import { canHostTalk } from "../../../src/logic/review/talk-host.ts";
import type { RatingMode } from "../../contract/rating-mode.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import type { SignedIn } from "../auth/session.ts";
import { openTestDatabase } from "../store/testing.fixtures.ts";
import { fillTraining } from "../training/fill.ts";
import { TRAINING_ADMIN, TRAINING_LEAD } from "../training/training-people.ts";
import { leadSheet, selfSheet } from "./sheets.ts";

export const MARK = "HIDDEN-NOTE-7f3a";
/**
Has sent nothing yet.
*/
export const FILLING = "denis-polyansky";
/**
Has sent the self-rating; the tech lead has not sent.
*/
export const WAITING = "olga-klyucheva";
/**
Both sides have sent.
*/
export const TALKING = "igor-lugov";
export const FOREIGN = "Такой оценки нет или она вам не видна";
export const NOT_NOW = "Отозвать отправку сейчас нельзя";

export function person(personId: string, rest: Partial<SignedIn> = {}): SignedIn {
  return { personId, name: "", isAdmin: false, isAssessed: true, isReviewer: false, ...rest };
}

export const LEAD = person(TRAINING_LEAD.id, { isReviewer: true });
export const ADMIN_LEAD = person(TRAINING_LEAD.id, { isReviewer: true, isAdmin: true });

export async function training(t: TestContext): Promise<PrismaClient> {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await fillTraining(client);
  return client;
}

export async function reviewOf(client: PrismaClient, personId: string): Promise<string> {
  const review = await client.review.findFirst({
    where: { personId, period: { closedAt: null } },
    select: { id: true },
  });
  return required(review?.id);
}

export interface Call {
  readonly model: string | undefined;
  readonly operation: string;
  readonly args: unknown;
}

/**
The same database that writes down what it is asked, and may change an answer to stage a race.
*/
export function watched(
  client: PrismaClient,
  answer: (call: Call, result: unknown) => unknown = (_, result) => result,
): { readonly client: PrismaClient; readonly calls: Call[] } {
  const calls: Call[] = [];
  const extended = client.$extends({
    query: {
      async $allOperations({ model, operation, args, query }) {
        const call: Call = { model, operation, args };
        calls.push(call);
        const result: unknown = await query(args);
        return answer(call, result);
      },
    },
  });
  return { client: extended as unknown as PrismaClient, calls };
}

/**
A choice of the reviewer the way a card makes it: with who holds the check now.
*/
export async function choiceOf(
  client: PrismaClient,
  reviewId: string,
  reviewerId: string,
): Promise<{ reviewId: string; reviewerId: string; reviewerWas: string | null }> {
  const review = await client.review.findUnique({ where: { id: reviewId } });
  return { reviewId, reviewerId, reviewerWas: review?.reviewerId ?? null };
}

interface TestCard {
  personId: string;
  name: string;
  jobTitleId: string | null;
  gradeId: string | null;
  teamId: string | null;
  manualRole: string | null;
}

/**
The fields a save of the card sends back, as the database holds them.
*/
export async function cardOf(client: PrismaClient, personId: string): Promise<TestCard> {
  const { name, jobTitleId, gradeId, teamId, manualRole } = await cardWithMode(client, personId);
  return { personId, name, jobTitleId, gradeId, teamId, manualRole };
}

export async function cardWithMode(
  client: PrismaClient,
  personId: string,
): Promise<TestCard & { ratingModeWas: RatingMode }> {
  const {
    name,
    jobTitleId,
    gradeId,
    teamId,
    manualRole,
    ratingMode: ratingModeWas,
  } = await client.person.findUniqueOrThrow({ where: { id: personId } });
  return { personId, name, jobTitleId, gradeId, teamId, manualRole, ratingModeWas };
}

export function isReviewLock({ operation, args }: Call): boolean {
  return operation === "$queryRaw" && JSON.stringify(args).includes("FOR UPDATE OF");
}

/**
The error a person gets, as the server sends it.
*/
export async function refusal(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    return error instanceof Error ? error.message : "unknown";
  }
  return assert.fail("the action went through");
}

/**
The first skill of the sheet, whatever it holds: enough for a call that must only name a real row.
*/
export async function firstSkillOf(client: PrismaClient, viewer: SignedIn): Promise<string> {
  const sheet = await selfSheet(client, viewer);
  return required(sheet?.skills[0]?.id);
}

/**
The first skill of the sheet the person has already answered: one that sending has marked or the
employee has filled. The sheet lists the whole catalogue, so a plain first row could be a skill
nobody has ever rated.
*/
export async function ratedSkillOf(client: PrismaClient, viewer: SignedIn): Promise<string> {
  const sheet = await selfSheet(client, viewer);
  return required(sheet?.skills.find(({ value }) => value !== null)?.id);
}

export async function skillsForLead(
  client: PrismaClient,
  reviewId: string,
): Promise<{ readonly main: string[]; readonly rest: string[] }> {
  const { skills } = await leadSheet(client, LEAD, reviewId);
  const ids = (isMain: boolean): string[] =>
    skills.filter(({ main }) => main === isMain).map(({ id }) => id);
  return { main: ids(true), rest: ids(false) };
}

export async function rateAs(
  client: PrismaClient,
  reviewId: string,
  skillIds: readonly string[],
): Promise<void> {
  const api = callerOf(client, LEAD);
  await api.save({ reviewId, ratings: skillIds.map((skillId) => ({ skillId, value: 1 })) });
}

const HIGHEST_MARK = 3;

export const ADMIN = person(TRAINING_ADMIN.id, { isAdmin: true, isAssessed: false });
/**
Whoever leads the talk is found by the rule itself, so a change of the rule changes the tests with it.
*/
export const HOST: SignedIn = required(
  [ADMIN, LEAD].find((viewer) =>
    canHostTalk(viewer, relationTo(viewer, { personId: TALKING, reviewerId: TRAINING_LEAD.id })),
  ),
);

/**
The review of a person with both sides sent and the talk open.
*/
export async function talked(client: PrismaClient, personId: string = TALKING): Promise<string> {
  const reviewId = await reviewOf(client, personId);
  await callerOf(client, HOST).openTalk({ reviewId });
  return reviewId;
}

/**
The tech lead sends the main skills only.
*/
export async function shortCourse(
  client: PrismaClient,
): Promise<{ readonly reviewId: string; readonly main: string[]; readonly rest: string[] }> {
  const reviewId = await reviewOf(client, WAITING);
  const skills = await skillsForLead(client, reviewId);
  await rateAs(client, reviewId, skills.main);
  await callerOf(client, LEAD).send({ reviewId, skillIds: skills.main });
  return { reviewId, ...skills };
}

export async function reviewerOf(client: PrismaClient, personId: string): Promise<string | null> {
  const id = await reviewOf(client, personId);
  const review = await client.review.findUniqueOrThrow({ where: { id } });
  return review.reviewerId;
}

/**
Every rating of one side becomes another one and gets a note that is easy to find. The time stays: when a
person worked is no secret.
*/
export async function replaceSide(
  client: PrismaClient,
  reviewId: string,
  side: "SELF" | "LEAD",
): Promise<void> {
  const rows = await client.rating.findMany({ where: { reviewId, side } });
  for (const { skillId, value, updatedAt } of rows) {
    await client.rating.update({
      where: { reviewId_skillId_side: { reviewId, skillId, side } },
      data: { value: HIGHEST_MARK - (value ?? 0), note: MARK, updatedAt },
    });
  }
}

/**
Exercise visibility with changed answers, readiness lost and restored, and no rows at all.
*/
export function selfChanges(
  client: PrismaClient,
  reviewId: string,
): readonly (() => Promise<unknown>)[] {
  const where = { reviewId, side: "SELF" } as const;
  return [
    () => replaceSide(client, reviewId, "SELF"),
    () => client.rating.updateMany({ where, data: { sentAt: null } }),
    () => client.rating.updateMany({ where, data: { sentAt: new Date() } }),
    () => client.rating.deleteMany({ where }),
  ];
}
