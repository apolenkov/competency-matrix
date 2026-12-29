// Sending, taking it back and saving, side by side.
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { loadCatalog } from "../../../src/io/catalog.ts";
import { ROLES } from "../../../src/io/catalog-files.ts";
import { required } from "../../../src/logic/required.ts";
import { mainShare, roleSkills } from "../../../src/logic/review/main-skills.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import type { SignedIn } from "../auth/session.ts";
import { TRAINING_PEOPLE } from "../training/training-people.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  FILLING,
  FOREIGN,
  LEAD,
  MARK,
  NOT_NOW,
  person,
  rateAs,
  ratedSkillOf,
  refusal,
  reviewOf,
  skillsForLead,
  training,
  WAITING,
} from "./blind.fixtures.ts";
import { leadSheet, selfSheet } from "./sheets.ts";

const NOT_ALL_MAIN = "Сначала ответьте по всем главным навыкам";
const NAME_ORDER = (a: string, b: string): number => a.localeCompare(b);

async function canRecall(
  client: PrismaClient,
  viewer: SignedIn,
  reviewId: string,
): Promise<boolean> {
  const sheet = await leadSheet(client, viewer, reviewId);
  return sheet.canRecall;
}

async function sentByLead(client: PrismaClient, reviewId: string): Promise<number> {
  return client.rating.count({ where: { reviewId, side: "LEAD", sentAt: { not: null } } });
}

interface Fixture {
  readonly client: PrismaClient;
  readonly reviewId: string;
  readonly main: string[];
  readonly rest: string[];
}

/**
A review where the tech lead has a draft rating of every skill.
*/
async function rated(t: TestContext): Promise<Fixture> {
  const client = await training(t);
  const reviewId = await reviewOf(client, WAITING);
  const { main, rest } = await skillsForLead(client, reviewId);
  await rateAs(client, reviewId, [...main, ...rest]);
  return { client, reviewId, main, rest };
}

test("the tech lead cannot send nothing, or a part before every main skill", async (t) => {
  const { client, reviewId, main, rest } = await rated(t);
  const api = callerOf(client, LEAD);
  for (const skillIds of [[], [required(rest[0])], main.slice(1)]) {
    assert.equal(await refusal(api.send({ reviewId, skillIds })), NOT_ALL_MAIN);
  }
  assert.equal(await sentByLead(client, reviewId), 0);
  await api.send({ reviewId, skillIds: main });
  const nothing = "Нет новых оценок для отправки";
  assert.equal(await refusal(api.send({ reviewId, skillIds: [] })), nothing);
  await api.send({ reviewId, skillIds: [required(rest[0])] });
  assert.equal(await sentByLead(client, reviewId), main.length + 1);
});

test("a stale window cannot replace a newer answer with zeros", async (t) => {
  const { client, reviewId, api, viewer, before } = await fillingSetup(t);
  const empty = emptyOfRole(before, FILLING);
  const skillId = required(empty[0]);
  const saved = await api.saveOwn({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
    ratings: [{ skillId, value: 3 }],
  });
  const zeros = empty.map((id) => ({ skillId: id, value: 0 }));
  await assert.rejects(
    api.saveOwn({
      reviewId,
      expected: "initial",
      requestId: crypto.randomUUID(),
      ratings: zeros,
    }),
    /другом окне/u,
  );
  await api.saveOwn({
    reviewId,
    expected: saved.revisionId,
    requestId: crypto.randomUUID(),
    ratings: zeros.filter((row) => row.skillId !== skillId),
  });
  const sheet = required(await selfSheet(client, viewer));
  const filled = sheet.skills.filter(({ id }) => empty.includes(id));
  for (const row of filled) {
    assert.equal(row.value, row.id === skillId ? 3 : 0);
    assert.equal(row.sent, true);
  }
});

test("the tech lead cannot send blanks as zero", async (t) => {
  const { client, reviewId, main } = await rated(t);
  const sending = callerOf(client, LEAD).send({ reviewId, skillIds: main, blanks: "zero" });
  assert.equal(await refusal(sending), "Пустые навыки оцените сами");
  assert.equal(await sentByLead(client, reviewId), 0);
});

test("manual recall is reserved for the reviewer", async (t) => {
  const { client, reviewId, main } = await rated(t);
  await callerOf(client, LEAD).send({ reviewId, skillIds: main });
  const own = callerOf(client, person(WAITING));
  assert.equal(await refusal(own.recall({ reviewId })), FOREIGN);
  assert.equal(await canRecall(client, LEAD, reviewId), true);
  await callerOf(client, LEAD).recall({ reviewId });
  assert.equal(await sentByLead(client, reviewId), 0);
});

test('"cannot rate" without a reason is not an answer', async (t) => {
  const { client, reviewId, main } = await rated(t);
  const api = callerOf(client, LEAD);
  const unable = { skillId: required(main[0]), cannotRate: true };
  await api.save({ reviewId, ratings: [{ ...unable, note: "  " }] });
  assert.equal(await refusal(api.send({ reviewId, skillIds: main })), NOT_ALL_MAIN);
  await api.save({ reviewId, ratings: [{ ...unable, note: "Не работали вместе" }] });
  await api.send({ reviewId, skillIds: main });
});

test("an administrator who has answered every skill cannot take it back", async (t) => {
  const { client, reviewId, main, rest } = await rated(t);
  const api = callerOf(client, ADMIN_LEAD);
  await api.send({ reviewId, skillIds: main });
  assert.equal(await canRecall(client, ADMIN_LEAD, reviewId), true);
  await api.recall({ reviewId });
  await api.send({ reviewId, skillIds: [...main, ...rest] });
  assert.equal(await canRecall(client, ADMIN_LEAD, reviewId), false);
  assert.equal(await refusal(api.recall({ reviewId })), NOT_NOW);
  // The same sending leaves a tech lead without that right free to take it back.
  assert.equal(await canRecall(client, LEAD, reviewId), true);
});

test("a tech lead who has read the self-rating as an administrator never takes it back", async (t) => {
  const { client, reviewId, main, rest } = await rated(t);
  const api = callerOf(client, ADMIN_LEAD);
  await api.send({ reviewId, skillIds: [...main, ...rest] });
  assert.equal(await canRecall(client, LEAD, reviewId), true);
  await ratingsView(client, ADMIN_LEAD, reviewId);
  // The same person once the rights of an administrator are gone.
  assert.equal(await canRecall(client, LEAD, reviewId), false);
  const recall = callerOf(client, LEAD).recall({ reviewId });
  assert.equal(await refusal(recall), NOT_NOW);
});

test("a started talk ends the reviewer recall", async (t) => {
  const { client, reviewId, main } = await rated(t);
  await callerOf(client, LEAD).send({ reviewId, skillIds: main });
  const employee = person(WAITING);
  await client.review.update({ where: { id: reviewId }, data: { talkOpenedAt: new Date() } });
  assert.equal(await canRecall(client, LEAD, reviewId), false);
  const recall = callerOf(client, employee).recall({ reviewId });
  assert.equal(await refusal(recall), FOREIGN);
  const sheet = required(await selfSheet(client, employee));
  assert.equal(sheet.canRecall, false);
});

test("the sheet of the tech lead carries the real share of the main skills", async (t) => {
  const { client, reviewId } = await rated(t);
  const sheet = await leadSheet(client, LEAD, reviewId);
  const names: readonly string[] = ROLES;
  const { role } = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  const index = names.indexOf(role);
  assert.equal(sheet.mainShare, mainShare(loadCatalog().skills, index));
});

test('a partial change keeps the rest, and a rating and "cannot rate" replace each other', async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, WAITING);
  const api = callerOf(client, LEAD);
  const { main } = await skillsForLead(client, reviewId);
  const skillId = required(main[0]);
  const after = async (change: object): Promise<unknown> => {
    await api.save({ reviewId, ratings: [{ skillId, ...change }] });
    return client.rating.findUniqueOrThrow({
      where: { reviewId_skillId_side: { reviewId, skillId, side: "LEAD" } },
      select: { value: true, cannotRate: true, note: true },
    });
  };
  const unable = { value: null, cannotRate: true, note: MARK };
  assert.deepEqual(await after({ cannotRate: true }), { ...unable, note: "" });
  assert.deepEqual(await after({ note: MARK }), unable);
  assert.deepEqual(await after({ value: 2 }), { value: 2, cannotRate: false, note: MARK });
  assert.deepEqual(await after({ cannotRate: false }), { value: 2, cannotRate: false, note: MARK });
  assert.deepEqual(await after({ cannotRate: true }), unable);
  const both = api.save({ reviewId, ratings: [{ skillId, value: 1, cannotRate: true }] });
  assert.equal(await refusal(both), "Либо оценка, либо «не могу оценить»");
});

test('nobody can say "cannot rate" about themselves, and nothing is taken back unsent', async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, FILLING);
  const api = callerOf(client, person(FILLING));
  const skillId = await ratedSkillOf(client, person(FILLING));
  const ratings = [{ skillId, cannotRate: true }];
  const save = api.saveOwn({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
    ratings,
  });
  assert.equal(await refusal(save), "Себе нужно поставить оценку");
  assert.equal(await refusal(api.recall({ reviewId })), FOREIGN);
});

/**
Ids of the skills of the person's role: the earlier period has an answer for these and only these.
*/
function ownRoleIds(personId: string): Set<string> {
  const role = required(TRAINING_PEOPLE.find(({ id }) => id === personId)?.role);
  return new Set(roleSkills(loadCatalog().skills, role).map(({ id }) => id));
}

test("copying previous ratings completes the sheet and clearing one answer reopens it", async (t) => {
  const client = await training(t);
  const viewer = person(FILLING);
  const reviewId = await reviewOf(client, FILLING);
  const api = callerOf(client, viewer);
  const own = async (): Promise<NonNullable<Awaited<ReturnType<typeof selfSheet>>>> =>
    required(await selfSheet(client, viewer));
  const ownRole = ownRoleIds(FILLING);
  const start = await own();
  assert.equal(start.canTakePrevious, true);
  const filled = new Map(start.skills.map(({ id, value }) => [id, value]));
  const empty = start.skills.filter(({ value }) => value === null).map(({ id }) => id);
  assert.equal(await refusal(api.send({ reviewId, skillIds: [] })), FOREIGN);

  const { ids: takenIds, revisionId } = await api.fillPrevious({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
  });
  assert.deepEqual(
    takenIds.toSorted(NAME_ORDER),
    empty.filter((id) => ownRole.has(id)).toSorted(NAME_ORDER),
    "the button names what it filled: only the skills the earlier period knows by a whole mark",
  );
  const taken = await own();
  for (const { id, value } of taken.skills) {
    const before = filled.get(id) ?? null;
    if (before !== null) assert.equal(value, before, "a filled rating stays");
  }
  const ofRole = taken.skills.filter(({ id }) => ownRole.has(id));
  assert.ok(
    ofRole.every(({ value }) => value !== null),
    "a skill of the role now answers",
  );
  const foreign = taken.skills.filter(({ id }) => !ownRole.has(id) && filled.get(id) === null);
  assert.ok(
    foreign.every(({ value }) => value === null),
    "nothing is filled with a zero",
  );
  assert.ok(ofRole.every(({ sent }) => sent));
  assert.equal(taken.canRecall, false);
  await api.saveOwn({
    reviewId,
    expected: revisionId,
    requestId: crypto.randomUUID(),
    ratings: [{ skillId: required(takenIds[0]), value: null }],
  });
  assert.equal(
    await client.rating.count({ where: { reviewId, side: "SELF", sentAt: { not: null } } }),
    0,
    "clearing a required answer revokes readiness",
  );
});

/**
The skills of the person's role that the person has not answered yet.
*/
function emptyOfRole(
  sheet: { readonly skills: readonly { id: string; value: number | null }[] },
  personId: string,
): string[] {
  const ownRole = ownRoleIds(personId);
  return sheet.skills
    .filter(({ id, value }) => value === null && ownRole.has(id))
    .map(({ id }) => id);
}

/**
The opening of both tests about taking: training data, the caller and the sheet before the taking.
*/
async function fillingSetup(t: TestContext): Promise<{
  readonly client: PrismaClient;
  readonly reviewId: string;
  readonly api: ReturnType<typeof callerOf>;
  readonly viewer: SignedIn;
  readonly before: NonNullable<Awaited<ReturnType<typeof selfSheet>>>;
}> {
  const client = await training(t);
  const viewer = person(FILLING);
  const reviewId = await reviewOf(client, FILLING);
  const api = callerOf(client, viewer);
  const before = required(await selfSheet(client, viewer));
  return { client, reviewId, api, viewer, before };
}

test("a fractional mark of the earlier period is not taken, and empty skills stay empty", async (t) => {
  const { client, reviewId, api, viewer, before } = await fillingSetup(t);
  const [fractionalId, wholeId] = emptyOfRole(before, FILLING);
  const previous = await client.review.findFirstOrThrow({
    where: { personId: FILLING, period: { closedAt: { not: null } } },
    select: { id: true },
  });
  // An old workbook could hold a half mark; the screen scale knows only whole marks.
  const earlier = (skillId: string, value: number) =>
    client.rating.update({
      where: { reviewId_skillId_side: { reviewId: previous.id, skillId, side: "SELF" } },
      data: { value },
    });
  await earlier(required(fractionalId), 2.5);
  await earlier(required(wholeId), 3);
  const { ids: takenIds } = await api.fillPrevious({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
  });
  assert.ok(!takenIds.includes(required(fractionalId)), "the half mark is not taken");
  assert.ok(takenIds.includes(required(wholeId)), "the whole mark is taken");
  const after = required(await selfSheet(client, viewer));
  const find = (id: string) => required(after.skills.find(({ id: skillId }) => skillId === id));
  assert.equal(find(required(fractionalId)).value, null, "the half mark did not turn into a zero");
  assert.equal(find(required(wholeId)).value, 3, "the whole mark was taken as it was");
  const foreignId = required(after.skills.find(({ value }) => value === null)?.id);
  assert.equal(find(foreignId).value, null, "a skill without an earlier answer stays empty");
});

test("taking the previous ratings keeps the example already written", async (t) => {
  const { client, api, reviewId, viewer, before } = await fillingSetup(t);
  const skillId = required(emptyOfRole(before, FILLING)[0]);
  const saved = await api.saveOwn({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
    ratings: [{ skillId, note: MARK }],
  });
  await api.fillPrevious({ reviewId, expected: saved.revisionId, requestId: crypto.randomUUID() });
  const after = required(await selfSheet(client, viewer));
  const skill = required(after.skills.find(({ id }) => id === skillId));
  assert.notEqual(skill.value, null);
  assert.equal(skill.note, MARK);
});

test("a fractional imported answer is a blank when copying previous marks", async (t) => {
  const { client, reviewId, api, viewer, before } = await fillingSetup(t);
  const skillId = required(emptyOfRole(before, FILLING)[0]);
  await client.rating.create({
    data: { reviewId, skillId, side: "SELF", authorId: FILLING, value: 2.5 },
  });
  const { ids } = await api.fillPrevious({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
  });
  assert.ok(ids.includes(skillId));
  const sheet = required(await selfSheet(client, viewer));
  const answer = required(sheet.skills.find(({ id }) => id === skillId));
  assert.ok(Number.isSafeInteger(answer.value));
  assert.equal(answer.sent, true);
});

test("a restored employee cannot take drafts from a closed period", async (t) => {
  const { client, reviewId, api, viewer, before } = await fillingSetup(t);
  const skillId = required(emptyOfRole(before, FILLING)[0]);
  await api.saveOwn({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
    ratings: [{ skillId, value: 3 }],
  });
  const admin = callerOf(client, ADMIN);
  const period = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  await admin.deletePerson({ personId: FILLING });
  await admin.closePeriod({ periodId: period.id });
  const trash = await admin.trash();
  const entry = required(trash.find(({ kind }) => kind === "person"));
  await admin.restore({ trashId: entry.id });
  await admin.openPeriod();
  const sheet = required(await selfSheet(client, viewer));
  assert.notEqual(sheet.reviewId, reviewId);
  assert.equal(sheet.canTakePrevious, false);
  const { ids: copiedIds } = await api.fillPrevious({
    reviewId: sheet.reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
  });
  assert.deepEqual(copiedIds, []);
  const where = { reviewId, skillId, side: "SELF" as const };
  const original = await client.rating.findFirstOrThrow({ where });
  assert.deepEqual([original.value, original.sentAt], [3, null]);
  const other = person(WAITING);
  const sent = required(await selfSheet(client, other));
  assert.equal(sent.canTakePrevious, true);
  const { ids: taken } = await callerOf(client, other).fillPrevious({
    reviewId: sent.reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
  });
  assert.ok(taken.length > 0);
});

test("a stored refusal with only whitespace is not a lead answer", async (t) => {
  const { client, reviewId, main } = await rated(t);
  const skillId = required(main[0]);
  await client.rating.update({
    where: { reviewId_skillId_side: { reviewId, skillId, side: "LEAD" } },
    data: { value: null, cannotRate: true, note: "  " },
  });
  const api = callerOf(client, LEAD);
  assert.equal(await refusal(api.send({ reviewId, skillIds: main })), NOT_ALL_MAIN);
  assert.equal(await sentByLead(client, reviewId), 0);
  await api.save({ reviewId, ratings: [{ skillId, note: "Не работали вместе" }] });
  await api.send({ reviewId, skillIds: main });
});
