import assert from "node:assert/strict";
import test from "node:test";

import { callerOf } from "../server/api/caller.fixtures.ts";
import { peopleList } from "../server/people-list/people-list.ts";
import { ADMIN, LEAD, reviewOf, training } from "../server/review/blind.fixtures.ts";
import { leadSheet } from "../server/review/sheets.ts";
import { waitingPeople } from "../ui/admin/waiting-people.ts";
import { afterSend } from "./after-send.ts";

test("a hidden report leaves the waiting list only after the assigned reviewer sends", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, LEAD.personId);
  const waiting = async () => {
    const { rows } = await peopleList(client, ADMIN, "summary");
    return waitingPeople(rows, ADMIN.personId).map((row) => row.personId);
  };
  const before = await waiting();
  assert.ok(before.includes(LEAD.personId));
  const initial = await leadSheet(client, ADMIN, reviewId);
  const first = await afterSend(client, ADMIN, initial);
  assert.equal(first.afterSend, undefined);
  const api = callerOf(client, ADMIN);
  const skillIds = initial.skills.map((skill) => skill.id);
  await api.save({ reviewId, ratings: skillIds.map((skillId) => ({ skillId, value: 2 })) });
  await api.send({ reviewId, skillIds });
  const sent = await afterSend(client, ADMIN, await leadSheet(client, ADMIN, reviewId));
  assert.ok(sent.skills.every((skill) => skill.sent));
  assert.equal(sent.afterSend?.at(-1)?.href, `/admin/analysis?review=${reviewId}`);
  const after = await waiting();
  assert.ok(!after.includes(LEAD.personId));
  assert.ok(!after.includes(ADMIN.personId));
});

test("the next one is never the person of this sheet, even when their row is closed", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, LEAD.personId);
  // The former reviewer has sent everything, and the check has passed to the administrator since.
  await client.review.update({ where: { id: reviewId }, data: { reviewerId: "maria-snegova" } });
  const maria = { ...LEAD, personId: "maria-snegova" };
  const former = callerOf(client, maria);
  const sheet = await leadSheet(client, maria, reviewId);
  const skillIds = sheet.skills.map((skill) => skill.id);
  await former.save({ reviewId, ratings: skillIds.map((skillId) => ({ skillId, value: 2 })) });
  await former.send({ reviewId, skillIds });
  await client.review.update({ where: { id: reviewId }, data: { reviewerId: ADMIN.personId } });
  // Nobody else waits: the only row left to rate is the one of this very sheet.
  await client.person.updateMany({
    where: { id: { in: ["denis-polyansky", "olga-klyucheva"] } },
    data: { isActive: false },
  });
  const sheetNow = await leadSheet(client, ADMIN, reviewId);
  const { afterSend: links } = await afterSend(client, ADMIN, sheetNow);
  assert.deepEqual(links, []);
});

test("a sheet of a closed period offers neither its own person nor an analysis that is gone", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const reviewId = await reviewOf(client, LEAD.personId);
  const { skills } = await leadSheet(client, ADMIN, reviewId);
  const skillIds = skills.map((skill) => skill.id);
  await api.save({ reviewId, ratings: skillIds.map((skillId) => ({ skillId, value: 2 })) });
  await api.send({ reviewId, skillIds });
  // The former reviewer of the closed sheet checks the same single person in the next period.
  const lead = { ...ADMIN, isAdmin: false };
  const period = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  await api.closePeriod({ periodId: period.id });
  await api.openPeriod();
  const next = await reviewOf(client, LEAD.personId);
  await client.review.updateMany({
    where: { periodId: { not: period.id }, reviewerId: ADMIN.personId, id: { not: next } },
    data: { reviewerId: null },
  });
  const old = await leadSheet(client, lead, reviewId);
  const { afterSend: links } = await afterSend(client, lead, old);
  assert.deepEqual(links, [{ title: "Моя команда", href: "/group" }]);
  // With another reviewer the new check is open to the administrator, and still it is not this sheet.
  await client.review.update({ where: { id: next }, data: { reviewerId: "maria-snegova" } });
  const { afterSend: own } = await afterSend(
    client,
    ADMIN,
    await leadSheet(client, ADMIN, reviewId),
  );
  assert.ok(own?.every(({ title }) => !title.startsWith("Анализ")));
});
