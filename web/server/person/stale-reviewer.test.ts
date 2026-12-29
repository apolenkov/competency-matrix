// Another administrator's choice of the reviewer against an older card, and the save that did not finish.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { type TestContext } from "node:test";

import { required } from "../../../src/logic/required.ts";
import { RATING_MODE } from "../../contract/rating-mode.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import {
  ADMIN,
  cardOf,
  choiceOf,
  LEAD,
  person,
  refusal,
  reviewerOf,
  reviewOf,
  skillsForLead,
  TALKING,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";

const MARIA = "maria-snegova";
const ANNA = "anna-berezova";
const STALE_REVIEWER = "Проверяющего уже сменил другой администратор. Обновите карточку";
const OWN_CHECK =
  "Проверяющий здесь вы или оценивают вас. Такое меняет другой администратор: никто не назначает проверку себе";

async function setUp(t: TestContext) {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const reviewId = await reviewOf(client, TALKING);
  const away = await client.team.create({ data: { name: "Другая", leadId: MARIA } });
  return { client, api, reviewId, away };
}

/**
The other administrator names a reviewer, who writes a draft.
*/
async function namedByAnother(
  client: PrismaClient,
  reviewId: string,
): Promise<() => Promise<number>> {
  const api = callerOf(client, ADMIN);
  const { rest } = await skillsForLead(client, reviewId);
  await api.assignReviewer(await choiceOf(client, reviewId, ANNA));
  const where = { reviewId, side: "LEAD" as const, authorId: ANNA, sentAt: null };
  await client.rating.deleteMany({ where: { reviewId, skillId: required(rest[0]), side: "LEAD" } });
  await client.rating.create({ data: { ...where, skillId: required(rest[0]), value: 2 } });
  return () => client.rating.count({ where });
}

test("an old card that moves the team does not undo another's reviewer", async (t) => {
  const { client, api, reviewId, away } = await setUp(t);
  const card = await cardOf(client, TALKING);
  const drafts = await namedByAnother(client, reviewId);
  const late = api.savePerson({ ...card, teamId: away.id, reviewerWas: LEAD.personId });
  assert.equal(await refusal(late), STALE_REVIEWER);
  assert.equal(await reviewerOf(client, TALKING), ANNA);
  const { teamId } = await cardOf(client, TALKING);
  assert.equal(teamId, card.teamId);
  assert.equal(await drafts(), 1);
});

test("an old card that returns the lead does not undo another's reviewer", async (t) => {
  const { client, api, reviewId } = await setUp(t);
  const card = await cardOf(client, TALKING);
  const { selfOnly, withLead } = RATING_MODE;
  await api.savePerson({ ...card, ratingMode: selfOnly, ratingModeWas: withLead });
  // The old card shows nobody; the other administrator returns the lead and names a reviewer.
  await api.savePerson({ ...card, ratingMode: withLead, ratingModeWas: selfOnly });
  const drafts = await namedByAnother(client, reviewId);
  const back = { ratingMode: withLead, ratingModeWas: selfOnly, reviewerWas: null };
  assert.equal(await refusal(api.savePerson({ ...card, ...back })), STALE_REVIEWER);
  assert.equal(await reviewerOf(client, TALKING), ANNA);
  assert.equal(await drafts(), 1);
});

test("one's own card says nothing of who checks", async (t) => {
  const { client } = await setUp(t);
  const own = callerOf(client, person(TALKING, { isAdmin: true }));
  const card = await cardOf(client, TALKING);
  assert.equal(await own.savePerson({ ...card, reviewerWas: ANNA }), null);
});

test("a choice about one's own check answers the same in every mode", async (t) => {
  const { client, api, reviewId } = await setUp(t);
  const own = callerOf(client, person(TALKING, { isAdmin: true }));
  const card = await cardOf(client, TALKING);
  const choose = async () => {
    const choice = await choiceOf(client, reviewId, ANNA);
    return refusal(own.assignReviewer(choice));
  };
  assert.equal(await choose(), OWN_CHECK);
  const { selfOnly: ratingMode, withLead: ratingModeWas } = RATING_MODE;
  await api.savePerson({ ...card, ratingMode, ratingModeWas });
  assert.equal(await choose(), OWN_CHECK);
});

test("a lost card reply after a team move can be repeated only for that save", async (t) => {
  const { client, api, reviewId, away } = await setUp(t);
  const card = await cardOf(client, TALKING);
  const edit = { ...card, teamId: away.id, reviewerWas: LEAD.personId, saveId: randomUUID() };
  await api.savePerson(edit);
  assert.equal(await api.savePerson(edit), MARIA);
  const other = { ...edit, saveId: randomUUID() };
  assert.equal(await refusal(api.savePerson(other)), STALE_REVIEWER);
  const where = { targetId: TALKING, action: "CHANGE_PERSON" as const };
  assert.equal(await client.auditEvent.count({ where }), 1);
  await api.assignReviewer({ reviewId, reviewerId: WAITING, reviewerWas: MARIA });
  assert.equal(await refusal(api.savePerson(edit)), STALE_REVIEWER);
  assert.equal(await reviewerOf(client, TALKING), WAITING);
});

for (const source of ["choice", "receipt"]) {
  test(`a matching ${source} never rolls back another administrator's transfer`, async (t) => {
    const { client, api, reviewId, away } = await setUp(t);
    const second = await client.person.create({ data: { name: "Второй админ", isAdmin: true } });
    const other = callerOf(client, person(second.id, { isAdmin: true }));
    const card = await cardOf(client, TALKING);
    const old = { ...card, reviewerWas: LEAD.personId };
    const move = { ...old, teamId: away.id, saveId: randomUUID() };
    const team = await client.team.create({ data: { name: "Новая", leadId: ANNA } });
    if (source === "receipt") await api.savePerson(move);
    await other.movePerson({ personId: TALKING, teamId: team.id });
    if (source === "receipt") await other.assignReviewer(await choiceOf(client, reviewId, MARIA));
    const edit = source === "receipt" ? move : { ...old, pickedReviewer: ANNA };
    const reviewer = source === "receipt" ? MARIA : ANNA;
    assert.equal(await reviewerOf(client, TALKING), reviewer);
    assert.equal(await refusal(api.savePerson(edit)), STALE_REVIEWER);
    const current = await cardOf(client, TALKING);
    assert.equal(current.teamId, team.id);
    assert.equal(await reviewerOf(client, TALKING), reviewer);
  });
}

test("a name typed after losing the team move reply is still saved", async (t) => {
  const { client, api, away } = await setUp(t);
  const card = await cardOf(client, TALKING);
  const edit = { ...card, teamId: away.id, reviewerWas: LEAD.personId, saveId: randomUUID() };
  await api.savePerson(edit);
  const name = "Новое имя";
  assert.equal(await api.savePerson({ ...edit, name }), MARIA);
  const updated = await cardOf(client, TALKING);
  assert.equal(updated.name, name);
});

test("a name typed after losing the reviewer reply does not undo another admin's choice", async (t) => {
  const { client, api, reviewId } = await setUp(t);
  const second = await client.person.create({ data: { name: "Второй админ", isAdmin: true } });
  const other = callerOf(client, person(second.id, { isAdmin: true }));
  const card = await cardOf(client, TALKING);
  const edit = { ...card, reviewerWas: LEAD.personId, pickedReviewer: WAITING };
  const saved = await api.savePerson(edit);
  await api.assignReviewer({ reviewId, reviewerId: WAITING, reviewerWas: saved });
  const name = "Новое имя";
  assert.equal(await api.savePerson({ ...edit, name }), WAITING);
  await other.assignReviewer(await choiceOf(client, reviewId, ANNA));
  const late = api.savePerson({ ...edit, name: "Поздняя правка" });
  assert.equal(await refusal(late), STALE_REVIEWER);
  assert.equal(await reviewerOf(client, TALKING), ANNA);
  const updated = await cardOf(client, TALKING);
  assert.equal(updated.name, name);
});

test("a repeat made over what the save has answered is accepted", async (t) => {
  const { client, api, reviewId, away } = await setUp(t);
  await client.person.update({ where: { id: ANNA }, data: { isAdmin: true } });
  // She has seen the self-rating and cannot become the reviewer.
  await ratingsView(client, person(ANNA, { isAdmin: true }), reviewId);
  const card = { ...(await cardOf(client, TALKING)), teamId: away.id };
  const saved = await api.savePerson({ ...card, reviewerWas: LEAD.personId });
  const refused = api.assignReviewer({ reviewId, reviewerId: ANNA, reviewerWas: saved });
  assert.match(await refusal(refused), /уже видел самооценку/u);
  assert.equal(await api.savePerson({ ...card, reviewerWas: saved }), saved);
  await api.assignReviewer({ reviewId, reviewerId: WAITING, reviewerWas: saved });
  assert.equal(await reviewerOf(client, TALKING), WAITING);
});
