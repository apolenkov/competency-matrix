// Who rates the person: the choice on the card moves the open check and decides what counts.
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { required } from "../../../src/logic/required.ts";
import { RATING_MODE, type RatingMode } from "../../contract/rating-mode.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { assignReviewer } from "../admin/reviewers.ts";
import { peopleList } from "../people-list/people-list.ts";
import {
  ADMIN,
  cardWithMode,
  choiceOf,
  LEAD,
  refusal,
  reviewOf,
  TALKING,
  training,
} from "../review/blind.fixtures.ts";
import { leadSheet } from "../review/sheets.ts";
import { personCard, savePerson } from "./card-view.ts";

async function started(t: TestContext) {
  const client = await training(t);
  const choose = async (ratingMode: RatingMode, personId = TALKING): Promise<void> => {
    const card = await cardWithMode(client, personId);
    const edit = { ...card, ratingMode };
    await savePerson(client, ADMIN, edit);
  };
  const row = async () => {
    const { rows } = await peopleList(client, ADMIN);
    return required(rows.find(({ personId }) => personId === TALKING));
  };
  return { client, choose, row, reviewId: await reviewOf(client, TALKING) };
}

test("without the lead the self-rating counts alone, and the lead comes back with the mode", async (t) => {
  const { client, choose, row, reviewId } = await started(t);
  const both = await row();
  assert.ok(required(both.sides).leadPoints !== null);
  await choose(RATING_MODE.selfOnly);
  const alone = await row();
  assert.equal(alone.assessed, true);
  assert.ok(required(alone.sides).ownPoints !== null);
  assert.equal(alone.sides?.leadPoints, null);
  const review = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  assert.equal(review.reviewerId, null);
  // The former lead has no way to the sheet, and nobody is named past the mode.
  assert.notEqual(await refusal(leadSheet(client, LEAD, reviewId)), "");
  const named = assignReviewer(client, ADMIN, await choiceOf(client, reviewId, LEAD.personId));
  assert.equal(await refusal(named), "Этого человека оценивают без лида");
  await choose(RATING_MODE.withLead);
  const { view } = await personCard(client, ADMIN, TALKING);
  assert.equal(view.reviewerId, LEAD.personId);
  const back = await row();
  assert.deepEqual(back.sides, both.sides);
});

test("the administrator who leads the team gives the lead back without taking the check", async (t) => {
  const { client, choose } = await started(t);
  const inOwnTeam = "olga-klyucheva";
  const reviewId = await reviewOf(client, inOwnTeam);
  await choose(RATING_MODE.selfOnly, inOwnTeam);
  await choose(RATING_MODE.withLead, inOwnTeam);
  const free = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  assert.equal(free.reviewerId, null);
  await assignReviewer(client, ADMIN, await choiceOf(client, reviewId, LEAD.personId));
  const { view } = await personCard(client, ADMIN, inOwnTeam);
  assert.equal(view.reviewerId, LEAD.personId);
});

test("the administrator in place of the lead is awaited", async (t) => {
  const { choose, row } = await started(t);
  await choose(RATING_MODE.withAdmin);
  const { assessed, roles } = await row();
  assert.equal(assessed, false);
  assert.equal(roles[0]?.reason, "ждёт оценки администратора");
});

test("a person who is not rated leaves the assessment and comes back with every mark", async (t) => {
  const { client, choose, row, reviewId } = await started(t);
  const marks = await client.rating.count({ where: { reviewId } });
  assert.ok(marks > 0);
  await choose(RATING_MODE.none);
  const { assessed, reviewId: shown, sides } = await row();
  assert.deepEqual([assessed, shown, sides], [null, null, null]);
  assert.notEqual(await refusal(ratingsView(client, ADMIN, reviewId)), "");
  await choose(RATING_MODE.withLead);
  const back = await row();
  assert.equal(back.reviewId, reviewId);
  assert.equal(await client.rating.count({ where: { reviewId } }), marks);
});

test("nobody decides how they are rated themselves", async (t) => {
  const { choose } = await started(t);
  assert.equal(
    await refusal(choose(RATING_MODE.selfOnly, ADMIN.personId)),
    "Как оценивать вас, решает другой администратор",
  );
});

test("the administrator who checks a person changes none of their modes", async (t) => {
  const { client, choose } = await started(t);
  const checked = "viktor-ozerov";
  const reviewId = await reviewOf(client, checked);
  const before = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  assert.equal(before.reviewerId, ADMIN.personId);
  assert.equal(
    await refusal(choose(RATING_MODE.none, checked)),
    "Проверяющий здесь вы или оценивают вас. Такое меняет другой администратор: никто не назначает проверку себе",
  );
  const person = await client.person.findUniqueOrThrow({ where: { id: checked } });
  assert.equal(person.ratingMode, RATING_MODE.withLead);
  const after = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  assert.equal(after.reviewerId, ADMIN.personId);
});

test("a sent rating of the lead keeps the score from being called the self-rating", async (t) => {
  const { client, choose, row, reviewId } = await started(t);
  await client.review.update({ where: { id: reviewId }, data: { reviewerId: null } });
  const sheetRow = async () => {
    const { people } = await adminSheet(client, ADMIN, "read");
    return required(people.find(({ personId }) => personId === TALKING));
  };
  const isSelfOnly = async (): Promise<boolean> => {
    const { isSelfOnly: isOnly } = await sheetRow();
    return isOnly;
  };
  const pointsNow = async (): Promise<number> => {
    const { points } = await sheetRow();
    return required(points ?? undefined);
  };
  const isAlone = async (): Promise<boolean | undefined> => {
    const { sides } = await row();
    return sides?.isAlone;
  };
  assert.deepEqual([await isSelfOnly(), await isAlone()], [false, false]);
  // The smaller of the two marks still counts, so the former lead still limits the score.
  const limited = await pointsNow();
  await choose(RATING_MODE.selfOnly);
  assert.deepEqual([await isSelfOnly(), await isAlone()], [true, true]);
  assert.ok(limited < (await pointsNow()));
});
