// The drafts of a tech lead: whose they are, who sees them and what removes them.
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { RATING_MODE, type RatingMode } from "../../contract/rating-mode.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import {
  ADMIN,
  cardWithMode,
  choiceOf,
  LEAD,
  person,
  refusal,
  reviewOf,
  skillsForLead,
  TALKING,
  training,
} from "../review/blind.fixtures.ts";
import { leadSheet } from "../review/sheets.ts";

const OTHER_ID = "maria-snegova";
const OTHER = person(OTHER_ID, { isReviewer: true });
const SECRET = "Слова прежнего проверяющего";

async function started(t: TestContext) {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const lead = callerOf(client, LEAD);
  const other = callerOf(client, OTHER);
  const reviewId = await reviewOf(client, TALKING);
  const { rest } = await skillsForLead(client, reviewId);
  const where = { reviewId, side: "LEAD" as const, sentAt: { not: null } };
  const sentBefore = await client.rating.findMany({ where });
  const taken = new Set(sentBefore.map(({ skillId }) => skillId));
  const [first, second] = rest.filter((id) => !taken.has(id));
  assert.ok(first !== undefined && second !== undefined);
  const home = await client.person.findUniqueOrThrow({ where: { id: TALKING } });
  const away = await client.team.create({ data: { name: "Другая", leadId: OTHER_ID } });
  const save = async (edit: { teamId?: string | null; ratingMode?: RatingMode }): Promise<void> => {
    const card = await cardWithMode(client, TALKING);
    await api.savePerson({ ...card, ...edit });
  };
  const toOther = () => save({ teamId: away.id });
  const toHome = () => save({ teamId: home.teamId });
  const drafts = () =>
    client.rating.findMany({
      where: { reviewId, side: "LEAD", sentAt: null },
      select: { skillId: true, value: true, note: true },
      orderBy: { skillId: "asc" },
    });
  return {
    client,
    api,
    lead,
    other,
    reviewId,
    first,
    second,
    home,
    away,
    save,
    toOther,
    toHome,
    drafts,
  };
}

function answer(skillId: string) {
  return { skillId, cannotRate: true, note: SECRET };
}

test("a reviewer named by hand gets the draft back after a way through the self-rating", async (t) => {
  const { client, api, other, reviewId, first, save, drafts } = await started(t);
  await api.assignReviewer(await choiceOf(client, reviewId, OTHER_ID));
  await other.save({ reviewId, ratings: [answer(first)] });
  const written = await drafts();
  await save({ ratingMode: RATING_MODE.selfOnly });
  // The two requests of the card: first the mode, then the same reviewer again.
  await save({ ratingMode: RATING_MODE.withLead });
  await api.assignReviewer(await choiceOf(client, reviewId, OTHER_ID));
  assert.deepEqual(await drafts(), written);
});

test("a team changed together with the mode keeps the draft for the way back", async (t) => {
  const { lead, reviewId, first, away, home, save, drafts } = await started(t);
  await lead.save({ reviewId, ratings: [answer(first)] });
  const written = await drafts();
  await save({ teamId: away.id, ratingMode: RATING_MODE.selfOnly });
  await save({ teamId: home.teamId, ratingMode: RATING_MODE.withLead });
  assert.deepEqual(await drafts(), written);
});

test("another reviewer starts from a clean line and sends only their own", async (t) => {
  const { client, lead, other, reviewId, first, second, toOther, toHome, drafts } =
    await started(t);
  await lead.save({ reviewId, ratings: [answer(first), answer(second)] });
  await toOther();
  const isLeaked = async () => {
    const sheet = await leadSheet(client, OTHER, reviewId);
    const view = await ratingsView(client, ADMIN, reviewId);
    return JSON.stringify([sheet, view]).includes(SECRET);
  };
  assert.ok(!(await isLeaked()));
  const nothing = other.send({ reviewId, skillIds: [first, second] });
  assert.equal(await refusal(nothing), "Нет новых оценок для отправки");
  await other.save({ reviewId, ratings: [{ skillId: first, value: 2 }] });
  await other.send({ reviewId, skillIds: [first, second] });
  const where = { reviewId_skillId_side: { reviewId, skillId: first, side: "LEAD" as const } };
  const sent = await client.rating.findUniqueOrThrow({ where });
  assert.deepEqual(
    [sent.value, sent.cannotRate, sent.note, sent.authorId],
    [2, false, "", OTHER_ID],
  );
  assert.ok(!(await isLeaked()));
  assert.deepEqual(await drafts(), [{ skillId: second, value: null, note: SECRET }]);
  await toHome();
  assert.ok(JSON.stringify(await leadSheet(client, LEAD, reviewId)).includes(SECRET));
});

test("a draft of a loaded book belongs to the reviewer who holds it", async (t) => {
  const { client, reviewId, first, toOther, toHome } = await started(t);
  const data = { reviewId, skillId: first, side: "LEAD" as const, cannotRate: true, note: SECRET };
  await client.rating.create({ data });
  const isShownTo = async (viewer: typeof LEAD) =>
    JSON.stringify(await leadSheet(client, viewer, reviewId)).includes(SECRET);
  assert.ok(await isShownTo(LEAD));
  await toOther();
  assert.ok(!(await isShownTo(OTHER)));
  await toHome();
  assert.ok(await isShownTo(LEAD));
});

test("an answer the new reviewer recalls stays on their sheet", async (t) => {
  const { lead, other, client, reviewId, first, toOther } = await started(t);
  await lead.save({ reviewId, ratings: [{ skillId: first, value: 3 }] });
  await lead.send({ reviewId, skillIds: [first] });
  await toOther();
  await other.recall({ reviewId });
  const { skills } = await leadSheet(client, OTHER, reviewId);
  assert.equal(skills.find(({ id }) => id === first)?.value, 3);
});

test("a choice made over a reviewer already changed is refused", async (t) => {
  const { api, client, reviewId } = await started(t);
  await api.assignReviewer({ reviewId, reviewerId: OTHER_ID, reviewerWas: LEAD.personId });
  const late = api.assignReviewer({
    reviewId,
    reviewerId: LEAD.personId,
    reviewerWas: LEAD.personId,
  });
  assert.equal(
    await refusal(late),
    "Проверяющего уже сменил другой администратор. Обновите карточку",
  );
  const { reviewerId } = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  assert.equal(reviewerId, OTHER_ID);
  // A repeated request finds its own choice made.
  await api.assignReviewer({ reviewId, reviewerId: OTHER_ID, reviewerWas: LEAD.personId });
});

function withoutSnapshot(client: PrismaClient, meanwhile: () => Promise<unknown>): PrismaClient {
  let isDone = false;
  const spy = client.$extends({
    query: {
      rating: {
        async findMany({ args, query }) {
          if (!isDone && args.select?.note === true) {
            isDone = true;
            await meanwhile();
          }
          return query(args);
        },
      },
    },
  }) as unknown as PrismaClient;
  return transacting(spy, (work: (store: PrismaClient) => Promise<unknown>) => work(spy));
}

function transacting(client: PrismaClient, $transaction: unknown): PrismaClient {
  const get = (target: PrismaClient, key: string | symbol): unknown =>
    key === "$transaction" ? $transaction : Reflect.get(target, key);
  return new Proxy(client, { get });
}

test("a check moved back between the rights and the rows gives the draft to nobody else", async (t) => {
  const { client, lead, reviewId, first, toOther, toHome } = await started(t);
  await lead.save({ reviewId, ratings: [answer(first)] });
  await toOther();
  const spy = withoutSnapshot(client, toHome);
  const sheet = await leadSheet(spy, OTHER, reviewId);
  assert.ok(!JSON.stringify(sheet).includes(SECRET));
});

test("the sheet of the reviewer is read at one moment", async (t) => {
  const { client, reviewId } = await started(t);
  const levels: unknown[] = [];
  const real = client.$transaction.bind(client);
  const spy = transacting(client, (work: never, options?: { readonly isolationLevel?: string }) => {
    levels.push(options?.isolationLevel);
    return real(work, options as never);
  });
  await leadSheet(spy, LEAD, reviewId);
  assert.deepEqual(levels, ["RepeatableRead"]);
});

test("nothing typed over a hidden draft leaves it alone", async (t) => {
  const { lead, other, reviewId, first, toOther, drafts } = await started(t);
  await lead.save({ reviewId, ratings: [answer(first)] });
  const written = await drafts();
  await toOther();
  await other.save({ reviewId, ratings: [{ skillId: first, note: "" }] });
  await other.save({ reviewId, ratings: [{ skillId: first, value: null, cannotRate: false }] });
  assert.deepEqual(await drafts(), written);
});

test("an answer over a hidden draft and the clearing of an own one are written", async (t) => {
  const { lead, other, reviewId, first, toOther, drafts } = await started(t);
  await lead.save({ reviewId, ratings: [answer(first)] });
  await toOther();
  await other.save({ reviewId, ratings: [{ skillId: first, note: "Своё" }] });
  assert.deepEqual(await drafts(), [{ skillId: first, value: null, note: "Своё" }]);
  await other.save({ reviewId, ratings: [{ skillId: first, note: "" }] });
  assert.deepEqual(await drafts(), [{ skillId: first, value: null, note: "" }]);
});
