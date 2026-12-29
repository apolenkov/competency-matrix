// What the card of a person refuses, and what it keeps to itself.
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { required } from "../../../src/logic/required.ts";
import { RATING_MODE, RATING_MODES, type RatingMode } from "../../contract/rating-mode.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import {
  ADMIN,
  cardOf,
  LEAD,
  person,
  refusal,
  reviewOf,
  TALKING,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";

const MARIA = "maria-snegova";
const STALE_REVIEWER = "Проверяющего уже сменил другой администратор. Обновите карточку";
const OWN_MODE = "Как оценивать вас, решает другой администратор";

async function setUp(t: TestContext) {
  const client = await training(t);
  return { client, api: callerOf(client, ADMIN) };
}

test("a return into the assessment names nobody where the lead is the one who saves", async (t) => {
  const { client, api } = await setUp(t);
  const reviewId = await reviewOf(client, WAITING);
  const { role } = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  const card = { ...(await cardOf(client, WAITING)), manualRole: role };
  await client.team.update({
    where: { id: required(card.teamId ?? undefined) },
    data: { leadId: ADMIN.personId },
  });
  await api.savePerson({
    ...card,
    ratingMode: RATING_MODE.none,
    ratingModeWas: RATING_MODE.withLead,
  });
  const period = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  await api.closePeriod({ periodId: period.id });
  await api.openPeriod();
  const back = { ratingMode: RATING_MODE.withLead, ratingModeWas: RATING_MODE.none };
  assert.equal(await api.savePerson({ ...card, ...back }), null);
  const open = { personId: WAITING, period: { closedAt: null } };
  const review = await client.review.findFirstOrThrow({ where: open });
  assert.equal(review.reviewerId, null);
});

test("one's own card refuses any mode with the same words", async (t) => {
  const { client } = await setUp(t);
  const own = callerOf(client, person(TALKING, { isAdmin: true }));
  const card = await cardOf(client, TALKING);
  for (const ratingMode of RATING_MODES) {
    assert.equal(await refusal(own.savePerson({ ...card, ratingMode })), OWN_MODE);
  }
  // Without a mode the card is saved, and says nothing about the reviewer either.
  assert.equal(await own.savePerson(card), null);
});

test("one's own row of the analysis says nothing of the mode", async (t) => {
  const { client } = await setUp(t);
  const viewer = person(TALKING, { isAdmin: true });
  const reviewId = await reviewOf(client, TALKING);
  const rowIn = async (ratingMode: RatingMode) => {
    await client.person.update({ where: { id: TALKING }, data: { ratingMode } });
    await client.review.update({ where: { id: reviewId }, data: { reviewerId: null } });
    const { people } = await adminSheet(client, viewer, "analysis");
    return people.find(({ personId }) => personId === TALKING);
  };
  assert.deepEqual(await rowIn(RATING_MODE.selfOnly), await rowIn(RATING_MODE.withAdmin));
});

test("a change of the reviewer has to say who it is made over", async (t) => {
  const { client, api } = await setUp(t);
  const reviewId = await reviewOf(client, TALKING);
  const bare = { reviewId, reviewerId: MARIA } as Parameters<typeof api.assignReviewer>[0];
  await assert.rejects(api.assignReviewer(bare));
  const { reviewerId } = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  assert.equal(reviewerId, LEAD.personId);
});

test("a choice over the reviewer the save has named is refused after another's choice", async (t) => {
  const { client, api } = await setUp(t);
  const reviewId = await reviewOf(client, TALKING);
  const away = await client.team.create({ data: { name: "Другая", leadId: MARIA } });
  const card = await cardOf(client, TALKING);
  const saved = await api.savePerson({ ...card, teamId: away.id });
  assert.equal(saved, MARIA);
  await api.assignReviewer({ reviewId, reviewerId: LEAD.personId, reviewerWas: saved });
  const late = api.assignReviewer({ reviewId, reviewerId: WAITING, reviewerWas: saved });
  assert.equal(await refusal(late), STALE_REVIEWER);
});
