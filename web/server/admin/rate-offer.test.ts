// When the card of a person may offer the rating button: the offer must not walk into a refusal.
import assert from "node:assert/strict";
import test from "node:test";

import { callerOf } from "../api/caller.fixtures.ts";
import { peopleList } from "../people-list/people-list.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  FILLING,
  LEAD,
  person,
  reviewOf,
  shortCourse,
  talked,
  TALKING,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";
import { leadSheet } from "../review/sheets.ts";
import { rateOffer } from "./rate-offer.ts";

test("the card offers a rating to anyone with an open check and no result yet", async (t) => {
  const client = await training(t);
  assert.equal(await rateOffer(client, ADMIN, WAITING), "administrator");
  assert.equal(await rateOffer(client, ADMIN, FILLING), "administrator");
});

test("the card of the administrator themselves does not offer a rating", async (t) => {
  const client = await training(t);
  const self = person(WAITING, { isAdmin: true });
  assert.equal(await rateOffer(client, self, WAITING), null);
});

test("a person with an issued result is no longer offered a rating", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  await callerOf(client, ADMIN).issue({ reviewId });
  assert.equal(await rateOffer(client, ADMIN, TALKING), null);
});

test("a closed period and a person without a check are offered nothing", async (t) => {
  const client = await training(t);
  const lonely = await client.person.create({ data: { name: "Олег Пустов" } });
  assert.equal(await rateOffer(client, ADMIN, lonely.id), null, "no check in the period");
  await client.period.updateMany({ where: { closedAt: null }, data: { closedAt: new Date() } });
  assert.equal(await rateOffer(client, ADMIN, WAITING), null, "the period is closed");
});

test("the assigned reviewer is sent to the own sheet until every skill is answered", async (t) => {
  const client = await training(t);
  const personId = LEAD.personId;
  assert.equal(await rateOffer(client, ADMIN, personId), "reviewer");
  const reviewId = await reviewOf(client, personId);
  const { skills } = await leadSheet(client, ADMIN, reviewId);
  const skillIds = skills.map(({ id }) => id);
  const api = callerOf(client, ADMIN);
  await api.save({ reviewId, ratings: skillIds.map((skillId) => ({ skillId, value: 2 })) });
  assert.equal(await rateOffer(client, ADMIN, personId), "reviewer", "drafts are no answer yet");
  await api.send({ reviewId, skillIds });
  assert.equal(await rateOffer(client, ADMIN, personId), "administrator");
});

test("the card and the dashboard send the same people to the sheet of the reviewer", async (t) => {
  const client = await training(t);
  for (const viewer of [ADMIN, ADMIN_LEAD]) {
    const { rows } = await peopleList(client, viewer, "summary");
    for (const { personId, state } of rows) {
      const isHidden = state === "hidden" && personId !== viewer.personId;
      const offer = await rateOffer(client, viewer, personId);
      assert.equal(offer === "reviewer", isHidden, `${viewer.personId}: ${personId}`);
    }
  }
});

test("the offer tells a held back reviewer nothing of the issue", async (t) => {
  const client = await training(t);
  const { reviewId } = await shortCourse(client);
  assert.equal(await rateOffer(client, ADMIN_LEAD, WAITING), "reviewer");
  await callerOf(client, ADMIN).openTalk({ reviewId });
  await callerOf(client, ADMIN).issue({ reviewId });
  assert.equal(await rateOffer(client, ADMIN_LEAD, WAITING), "reviewer");
  assert.equal(await rateOffer(client, ADMIN, WAITING), null);
});
