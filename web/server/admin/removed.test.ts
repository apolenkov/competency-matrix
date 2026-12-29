// What is removed stays removed, and what comes back does not undo later choices.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { type Api, callerOf, idOf } from "../api/caller.fixtures.ts";
import { findPerson } from "../auth/saml-person.ts";
import { startSession } from "../auth/session.fixtures.ts";
import { whoIs } from "../auth/session.ts";
import { leadPerson } from "../person/lead-view.ts";
import {
  ADMIN,
  FOREIGN,
  LEAD,
  refusal,
  reviewOf,
  TALKING,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";
import { prepareWork } from "../setup/work.ts";
import { writeDecision } from "../store/journal.ts";
import { lockReview, openReview } from "../store/reviews.ts";
import { openTestDatabase } from "../store/testing.fixtures.ts";
import { TRAINING_LEAD } from "../training/training-people.ts";
import { journalEntries } from "./journal.ts";
import { rateOffer } from "./rate-offer.ts";

type Client = Awaited<ReturnType<typeof training>>;
function personOf(client: Client, id: string) {
  return client.person.findUniqueOrThrow({ where: { id } });
}

async function restoreAll(api: Api): Promise<void> {
  const deleted = await api.trash();
  for (const { id } of deleted) await api.restore({ trashId: id });
}

test("a removed person does not sign in and gets no identifier", async (t) => {
  const client = await training(t);
  const email = "removed@example.test";
  const data = { name: "Removed", email, deletedAt: new Date() };
  const { id } = await client.person.create({ data });
  assert.equal(await findPerson(client, { subject: "G-removed", email }), null);
  const unbound = await personOf(client, id);
  assert.equal(unbound.ssoSubject, null);
  await client.person.update({ where: { id }, data: { ssoSubject: "G-removed" } });
  assert.equal(await findPerson(client, { subject: "G-removed", email }), null);
});

test("the review of a removed person is not opened", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, WAITING);
  await client.person.update({ where: { id: WAITING }, data: { deletedAt: new Date() } });
  for (const open of [openReview, lockReview]) {
    const opening = client.$transaction((store) => open(store, reviewId));
    assert.equal(await refusal(opening), FOREIGN);
  }
});

test("a removed person is neither shown to the tech lead nor offered a rating", async (t) => {
  const client = await training(t);
  assert.equal(await rateOffer(client, ADMIN, WAITING), "administrator");
  await client.person.update({ where: { id: WAITING }, data: { deletedAt: new Date() } });
  assert.equal(await refusal(leadPerson(client, LEAD, WAITING)), FOREIGN);
  assert.equal(await rateOffer(client, ADMIN, WAITING), null);
});

test("a restored role returns its people, but not the ones moved since", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const [first, , third] = await api.roles();
  const { id: roleId, name } = required(first);
  const later = required(third).name;
  await client.person.update({ where: { id: TALKING }, data: { role: name, manualRole: name } });
  await client.person.update({ where: { id: WAITING }, data: { role: name, manualRole: name } });
  await api.deleteRole({ roleId });
  await client.person.update({ where: { id: WAITING }, data: { role: later, manualRole: later } });
  await restoreAll(api);
  const back = await personOf(client, TALKING);
  assert.deepEqual([back.role, back.manualRole], [name, name]);
  const moved = await personOf(client, WAITING);
  assert.deepEqual([moved.role, moved.manualRole], [later, later]);
});

test("the tech lead of a removed team is not named a reviewer", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const data = { name: "Removed team", leadId: TALKING, deletedAt: new Date() };
  const { id: teamId } = await client.team.create({ data });
  await client.person.update({ where: { id: WAITING }, data: { teamId } });
  const period = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  await api.closePeriod({ periodId: period.id });
  await api.openPeriod();
  const review = await client.review.findUniqueOrThrow({
    where: { id: await reviewOf(client, WAITING) },
  });
  assert.equal(review.reviewerId, TRAINING_LEAD.id);
});

test("a restored value does not undo a later choice", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  for (const name of ["Старая", "Замена", "Поздняя"]) await api.saveEntry({ kind: "job", name });
  const id = await idOf(api, "job", "Старая");
  const replacementId = await idOf(api, "job", "Замена");
  const later = await idOf(api, "job", "Поздняя");
  const where = { id: { in: [TALKING, WAITING] } };
  await client.person.updateMany({ where, data: { jobTitleId: id } });
  await api.deleteEntry({ kind: "job", id, replacementId });
  await client.person.update({ where: { id: WAITING }, data: { jobTitleId: later } });
  await restoreAll(api);
  const back = await personOf(client, TALKING);
  const moved = await personOf(client, WAITING);
  assert.deepEqual([back.jobTitleId, moved.jobTitleId], [id, later]);
});

test("a grade keeps the name of its level when the levels trade places", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const middle = await idOf(api, "level", "Middle");
  await api.saveEntry({ kind: "grade", name: "Первый", expectedLevelId: middle });
  await api.moveEntry({ kind: "level", id: middle, step: 1 });
  const grade = await client.grade.findFirstOrThrow({
    where: { name: "Первый" },
    include: { expectedLevel: true },
  });
  assert.equal(grade.expectedLevel?.name, "Middle");
});

test("a level held by the administrator alone is shown unused and deleted as unused", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.saveEntry({ kind: "level", name: "Ведущий", fromPoints: 950 });
  const assignedLevel = "Ведущий";
  await client.person.update({ where: { id: ADMIN.personId }, data: { assignedLevel } });
  const { level } = await api.dictionaries();
  assert.equal(level.find((row) => row.name === assignedLevel)?.uses, 0);
  await api.deleteEntry({ kind: "level", id: await idOf(api, "level", assignedLevel) });
  await restoreAll(api);
  const own = await personOf(client, ADMIN.personId);
  assert.equal(own.assignedLevel, assignedLevel);
});

test("a role named by the administrator makes a person assessed", async (t) => {
  const client = await training(t);
  const data = { name: "Named", manualRole: "Роль" };
  const { id } = await client.person.create({ data });
  const viewer = await whoIs(client, await startSession(client, id));
  assert.equal(viewer?.isAssessed, true);
});

test("a removed administrator does not count as an acting one", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  const email = "first@example.test";
  await prepareWork(client, email);
  await client.person.updateMany({ data: { deletedAt: new Date() } });
  await prepareWork(client, "second@example.test");
  assert.equal(await client.person.count({ where: { isAdmin: true, deletedAt: null } }), 1);
  await client.person.updateMany({ data: { deletedAt: new Date() } });
  // The same address again: the removed person comes back instead of failing the start.
  await prepareWork(client, email);
  assert.equal(await client.person.count({ where: { email, deletedAt: null } }), 1);
});

test("what an administrator rated about the reader is not in their journal", async (t) => {
  const client = await training(t);
  const actorId = TRAINING_LEAD.id;
  for (const targetId of [ADMIN.personId, TALKING]) {
    await writeDecision(client, { actorId, action: "RATE_AS_ADMIN", targetId });
  }
  const entries = await journalEntries(client, ADMIN, {});
  const rated = entries.filter(({ what }) => what.startsWith("оценка администратора"));
  assert.equal(rated.length, 1);
});

test("whoever checks only removed people is not a reviewer any more", async (t) => {
  const client = await training(t);
  const key = await startSession(client, TRAINING_LEAD.id);
  const before = await whoIs(client, key);
  assert.equal(before?.isReviewer, true);
  await client.person.updateMany({
    where: { reviews: { some: { reviewerId: TRAINING_LEAD.id } } },
    data: { deletedAt: new Date() },
  });
  const after = await whoIs(client, key);
  assert.equal(after?.isReviewer, false);
});

test("an unsupported trash entry is refused and kept for recovery", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  for (const kind of ["skill", "dictionary", "role"]) {
    const data = { kind, name: "Lost book", refId: "missing", actorId: ADMIN.personId };
    const { id } = await client.trash.create({ data: { ...data, data: { schemaVersion: 2 } } });
    const message = await refusal(api.restore({ trashId: id }));
    assert.equal(message, "Вернуть это пока нельзя");
    assert.ok(await client.trash.findUnique({ where: { id } }));
  }
});
