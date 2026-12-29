// Whose marks count: in a closed period, with a stale card, and for whoever leaves the assessment.
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { required } from "../../../src/logic/required.ts";
import { RATING_MODE, type RatingMode } from "../../contract/rating-mode.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { rateOffer } from "../admin/rate-offer.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { peopleList } from "../people-list/people-list.ts";
import {
  ADMIN,
  choiceOf,
  LEAD,
  refusal,
  reviewOf,
  skillsForLead,
  TALKING,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";
import { openReview } from "../store/reviews.ts";

const SELF_ONLY = "Этого человека оценивают только по самооценке";
const STALE = "Порядок оценки уже изменил другой администратор. Обновите карточку";

async function started(t: TestContext) {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const cardOf = async (personId: string) => {
    const { name, jobTitleId, gradeId, teamId, manualRole } = await client.person.findUniqueOrThrow(
      { where: { id: personId } },
    );
    return { personId, name, jobTitleId, gradeId, teamId, manualRole };
  };
  const choose = async (ratingMode: RatingMode): Promise<void> => {
    const where = { id: TALKING };
    const { ratingMode: ratingModeWas } = await client.person.findUniqueOrThrow({ where });
    await api.savePerson({ ...(await cardOf(TALKING)), ratingMode, ratingModeWas });
  };
  const row = async () => {
    const { rows } = await peopleList(client, ADMIN);
    return required(rows.find(({ personId }) => personId === TALKING));
  };
  const reviewId = await reviewOf(client, TALKING);
  const close = async (): Promise<void> => {
    const where = { closedAt: null };
    const { id: periodId } = await client.period.findFirstOrThrow({ where });
    await api.closePeriod({ periodId });
  };
  const compared = async () => {
    const { skills, roleScores } = await ratingsView(client, ADMIN, reviewId);
    return { skills, roleScores };
  };
  return { client, api, cardOf, choose, row, reviewId, close, compared };
}

test("a closed period keeps both sides when the mode of the person changes", async (t) => {
  const { choose, close, compared } = await started(t);
  await close();
  const before = await compared();
  assert.ok(before.skills.some(({ self, lead }) => lead !== null && self !== lead));
  await choose(RATING_MODE.selfOnly);
  assert.deepEqual(await compared(), before);
});

test("a period closed without the lead gets no former marks with a later mode", async (t) => {
  const { choose, close, compared } = await started(t);
  await choose(RATING_MODE.selfOnly);
  await close();
  const before = await compared();
  await choose(RATING_MODE.withLead);
  assert.deepEqual(await compared(), before);
  assert.ok(before.skills.every(({ lead }) => lead === null));
});

test("a review closed outside the assessment stays closed for reading", async (t) => {
  const { client, choose, close, reviewId } = await started(t);
  await choose(RATING_MODE.none);
  await close();
  await choose(RATING_MODE.withLead);
  assert.notEqual(await refusal(ratingsView(client, ADMIN, reviewId)), "");
});

test("an old answer of the administrator changes nothing for the self-rating alone", async (t) => {
  const { client, api, choose, row, reviewId, compared } = await started(t);
  const seen = async () => {
    const { people } = await adminSheet(client, ADMIN, "read");
    const sheet = required(people.find(({ personId }) => personId === TALKING));
    const { assessed, roles, sides } = await row();
    const { roleScores } = await compared();
    const { points, stage, verdict } = sheet;
    return { assessed, roles, sides, roleScores, points, stage, verdict };
  };
  // The sheet of the lead names the main skills, so they are read while there is a lead.
  const { main } = await skillsForLead(client, reviewId);
  await choose(RATING_MODE.selfOnly);
  const alone = await seen();
  assert.equal(alone.assessed, true);
  assert.ok(alone.roleScores.length > 0);
  await choose(RATING_MODE.withAdmin);
  const waiting = await seen();
  assert.deepEqual(waiting.roleScores, []);
  const [unknown, ...rest] = main;
  const silent = { skillId: required(unknown), cannotRate: true, note: "Не видел" };
  const ratings = [silent, ...rest.map((skillId) => ({ skillId, value: 0 }))];
  await api.adminSave({ reviewId, ratings });
  await api.adminSend({ reviewId, skillIds: main });
  const withAdmin = await seen();
  assert.ok(withAdmin.roleScores.length > 0);
  await choose(RATING_MODE.selfOnly);
  assert.deepEqual(await seen(), alone);
  await choose(RATING_MODE.withAdmin);
  assert.deepEqual(await seen(), withAdmin);
});

test("an old card cannot undo the mode another administrator has chosen", async (t) => {
  const { client, api, cardOf, choose } = await started(t);
  await choose(RATING_MODE.selfOnly);
  const card = await cardOf(TALKING);
  const stale = { ratingMode: RATING_MODE.withAdmin, ratingModeWas: RATING_MODE.withLead };
  const events = await client.auditEvent.count();
  const save = api.savePerson({ ...card, name: "Другое имя", ...stale });
  assert.equal(await refusal(save), STALE);
  // A bundle older than the field names no earlier mode, so it cannot change one.
  const unnamed = api.savePerson({ ...card, ratingMode: RATING_MODE.withAdmin });
  assert.equal(await refusal(unnamed), STALE);
  const kept = await client.person.findUniqueOrThrow({ where: { id: TALKING } });
  assert.deepEqual([kept.name, kept.ratingMode], [card.name, RATING_MODE.selfOnly]);
  assert.equal(await client.auditEvent.count(), events);
  const fresh = { ...stale, ratingModeWas: RATING_MODE.selfOnly };
  await api.savePerson({ ...card, ...fresh });
  const changed = await client.person.findUniqueOrThrow({ where: { id: TALKING } });
  assert.equal(changed.ratingMode, RATING_MODE.withAdmin);
});

test("the self-rating alone takes no rating of the administrator", async (t) => {
  const { client, api, choose, row, reviewId } = await started(t);
  const { main } = await skillsForLead(client, reviewId);
  const skillId = required(main[0]);
  const ratings = [{ skillId, value: 0 }];
  const send = () => api.adminSend({ reviewId, skillIds: [skillId] });
  await api.adminSave({ reviewId, ratings });
  await send();
  const offered = async () => {
    const { canRate } = await row();
    return [await rateOffer(client, ADMIN, TALKING), canRate];
  };
  const marks = () =>
    client.rating.findMany({ where: { reviewId }, orderBy: [{ skillId: "asc" }, { side: "asc" }] });
  const before = await offered();
  await choose(RATING_MODE.selfOnly);
  const kept = await marks();
  assert.deepEqual(await offered(), [null, false]);
  assert.equal(await refusal(api.adminSheetOf({ personId: TALKING })), SELF_ONLY);
  assert.equal(await refusal(api.adminSave({ reviewId, ratings })), SELF_ONLY);
  assert.equal(await refusal(send()), SELF_ONLY);
  assert.deepEqual(await marks(), kept);
  await choose(RATING_MODE.withLead);
  assert.deepEqual(await offered(), before);
  await api.adminSheetOf({ personId: TALKING });
  assert.deepEqual(await marks(), kept);
});

async function draftsOf(client: PrismaClient, reviewId: string, side: "LEAD" | "ADMIN") {
  const where = { reviewId, side, sentAt: null };
  const select = { skillId: true, value: true, cannotRate: true, note: true };
  return client.rating.findMany({ where, select, orderBy: { skillId: "asc" } });
}

test("the unsent answer of the administrator does not hold the result of the self-rating alone", async (t) => {
  const { client, api, choose, reviewId } = await started(t);
  const { main } = await skillsForLead(client, reviewId);
  await api.adminSave({ reviewId, ratings: [{ skillId: required(main[0]), value: 0 }] });
  const drafts = await draftsOf(client, reviewId, "ADMIN");
  assert.deepEqual(
    drafts.map(({ value }) => value),
    [0],
  );
  await choose(RATING_MODE.selfOnly);
  await api.openTalk({ reviewId });
  await api.issue({ reviewId });
  const results = await client.issuedResult.findMany({ where: { reviewId } });
  assert.equal(results.length, 1);
  const { skills, score } = required(results[0]).content as {
    skills: { id: string; self: number | null; lead: number | null }[];
    score: unknown;
  };
  assert.ok(skills.some(({ id, self }) => id === main[0] && (self ?? 0) > 0));
  assert.ok(skills.every(({ lead }) => lead === null));
  assert.ok(score !== undefined);
  assert.deepEqual(await draftsOf(client, reviewId, "ADMIN"), drafts);
});

test("a draft of the lead waits out every mode, and another reviewer starts without it", async (t) => {
  const { client, api, choose, reviewId } = await started(t);
  const { rest } = await skillsForLead(client, reviewId);
  const answer = { skillId: required(rest[0]), cannotRate: true, note: "Не видел" };
  await callerOf(client, LEAD).save({ reviewId, ratings: [answer] });
  const drafts = await draftsOf(client, reviewId, "LEAD");
  assert.equal(drafts.length, 1);
  for (const mode of [RATING_MODE.selfOnly, RATING_MODE.withAdmin, RATING_MODE.none]) {
    await choose(mode);
    await choose(RATING_MODE.withLead);
    assert.deepEqual(await draftsOf(client, reviewId, "LEAD"), drafts, mode);
  }
  await choose(RATING_MODE.selfOnly);
  await choose(RATING_MODE.withLead);
  await api.assignReviewer(await choiceOf(client, reviewId, "maria-snegova"));
  assert.deepEqual(await draftsOf(client, reviewId, "LEAD"), []);
});

test("a draft with nobody on the check is neither shown nor counted", async (t) => {
  const { client, api, cardOf } = await started(t);
  const reviewId = await reviewOf(client, WAITING);
  const { main } = await skillsForLead(client, reviewId);
  const ratings = main.map((skillId) => ({ skillId, value: 1 }));
  await callerOf(client, LEAD).save({ reviewId, ratings });
  const card = await cardOf(WAITING);
  const { selfOnly, withLead } = RATING_MODE;
  // The administrator leads this team, so the way back leaves the check to nobody.
  await api.savePerson({ ...card, ratingMode: selfOnly, ratingModeWas: withLead });
  await api.savePerson({ ...card, ratingMode: withLead, ratingModeWas: selfOnly });
  const { skills } = await ratingsView(client, ADMIN, reviewId);
  assert.ok(skills.every(({ lead }) => lead === null));
  const review = await client.$transaction((store) => openReview(store, reviewId));
  assert.ok(review.facts.filled.every(({ side }) => side === "SELF"));
  await api.assignReviewer(await choiceOf(client, reviewId, LEAD.personId));
  const back = await draftsOf(client, reviewId, "LEAD");
  assert.equal(back.length, main.length);
});

test("in place of the lead a mark that matches the hidden one is kept", async (t) => {
  const { client, api, choose, reviewId } = await started(t);
  const { main } = await skillsForLead(client, reviewId);
  const skillId = required(main[0]);
  const where = { reviewId_skillId_side: { reviewId, skillId, side: "LEAD" as const } };
  const { value } = await client.rating.findUniqueOrThrow({ where });
  await choose(RATING_MODE.withAdmin);
  await api.adminSave({ reviewId, ratings: [{ skillId, value }] });
  const drafts = await draftsOf(client, reviewId, "ADMIN");
  assert.deepEqual(
    drafts.map((draft) => [draft.skillId, draft.value]),
    [[skillId, value]],
  );
});

test("a repeated save of a recorded answer changes nothing after the return of the lead", async (t) => {
  const { client, api, choose, reviewId } = await started(t);
  const { main } = await skillsForLead(client, reviewId);
  const skillId = required(main[0]);
  const where = { reviewId_skillId_side: { reviewId, skillId, side: "LEAD" as const } };
  const { value } = await client.rating.findUniqueOrThrow({ where });
  const ratings = [{ skillId, value }];
  await choose(RATING_MODE.withAdmin);
  await api.adminSave({ reviewId, ratings });
  const written = await draftsOf(client, reviewId, "ADMIN");
  await choose(RATING_MODE.withLead);
  await api.adminSave({ reviewId, ratings });
  assert.deepEqual(await draftsOf(client, reviewId, "ADMIN"), written);
});

test("a change of the administrator undone leaves no draft", async (t) => {
  const { client, api, reviewId } = await started(t);
  const { main } = await skillsForLead(client, reviewId);
  const skillId = required(main[0]);
  const where = { reviewId_skillId_side: { reviewId, skillId, side: "LEAD" as const } };
  const { value } = await client.rating.findUniqueOrThrow({ where });
  await api.adminSave({ reviewId, ratings: [{ skillId, value: 0 }] });
  await api.adminSave({ reviewId, ratings: [{ skillId, value }] });
  assert.deepEqual(await draftsOf(client, reviewId, "ADMIN"), []);
});

test("the own row of the list hides the mode, as the own card does", async (t) => {
  const { client } = await started(t);
  const { rows } = await peopleList(client, ADMIN);
  const own = required(rows.find(({ personId }) => personId === ADMIN.personId));
  const other = required(rows.find(({ personId }) => personId === TALKING));
  assert.deepEqual([own.ratingMode, other.ratingMode], [null, RATING_MODE.withLead]);
});

test("whoever is not rated is checked by nobody, and the lead comes back", async (t) => {
  const { client, choose, reviewId } = await started(t);
  const sent = { reviewId, sentAt: { not: null } };
  const marks = await client.rating.count({ where: sent });
  const reviewerNow = async () => {
    const review = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
    return [review.reviewerId, review.isNamed];
  };
  await choose(RATING_MODE.none);
  assert.deepEqual(await reviewerNow(), [null, false]);
  assert.equal(await client.rating.count({ where: sent }), marks);
  await choose(RATING_MODE.withLead);
  assert.deepEqual(await reviewerNow(), [LEAD.personId, false]);
});
