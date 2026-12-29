// A result is made of sent marks only: a changed answer of the administrator is a draft until it is sent again.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import {
  ADMIN,
  refusal,
  reviewOf,
  skillsForLead,
  talked,
  training,
  WAITING,
} from "./blind.fixtures.ts";
import { resultSheet } from "./result-sheet.ts";

const NOT_SENT = "Есть неотправленные оценки администратора: сначала отправьте их";
const NOT_RATED = "Не по всем главным навыкам есть отправленная оценка";

test("a changed mark of the administrator holds the issue until it is sent", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const reviewId = await talked(client);
  const { main } = await skillsForLead(client, reviewId);
  const skillId = required(main[0]);
  await api.adminSave({ reviewId, ratings: [{ skillId, value: 0 }] });
  assert.equal(await refusal(api.issue({ reviewId })), NOT_SENT);
  assert.equal(await client.issuedResult.count({ where: { reviewId } }), 0);
  await api.adminSend({ reviewId, skillIds: [skillId] });
  await api.issue({ reviewId });
  const { skills } = await resultSheet(client, ADMIN, reviewId);
  assert.equal(skills.find(({ id }) => id === skillId)?.lead, 0);
});

test("an answer taken away with no mark of the tech lead under it holds the issue too", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const reviewId = await reviewOf(client, WAITING);
  const { main } = await skillsForLead(client, reviewId);
  await api.adminSave({ reviewId, ratings: main.map((skillId) => ({ skillId, value: 2 })) });
  await api.adminSend({ reviewId, skillIds: main });
  await api.openTalk({ reviewId });
  const skillId = required(main[0]);
  await api.adminSave({ reviewId, ratings: [{ skillId, value: null }] });
  assert.equal(await refusal(api.issue({ reviewId })), NOT_RATED);
  await api.adminSave({ reviewId, ratings: [{ skillId, value: 1 }] });
  assert.equal(await refusal(api.issue({ reviewId })), NOT_SENT);
  await api.adminSend({ reviewId, skillIds: [skillId] });
  await api.issue({ reviewId });
});

test("undo over a lead mark removes the admin draft and allows issue", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const reviewId = await talked(client);
  const { skillId, value } = await client.rating.findFirstOrThrow({
    where: { reviewId, side: "LEAD", sentAt: { not: null }, value: { not: null } },
  });
  const changed = value === 0 ? 1 : 0;
  await api.adminSave({ reviewId, ratings: [{ skillId, value: changed }] });
  assert.equal(await refusal(api.issue({ reviewId })), NOT_SENT);
  await api.adminSave({ reviewId, ratings: [{ skillId, value, cannotRate: false, note: "" }] });
  await api.issue({ reviewId });
  assert.equal(await client.rating.count({ where: { reviewId, side: "ADMIN" } }), 0);
});

test("undo restores a sent admin answer with its original sending", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const reviewId = await talked(client);
  const { main } = await skillsForLead(client, reviewId);
  const skillId = required(main[0]);
  const original = { skillId, value: 2, cannotRate: false, note: "Проверено" };
  await api.adminSave({ reviewId, ratings: [original] });
  await api.adminSend({ reviewId, skillIds: [skillId] });
  const where = { reviewId, side: "ADMIN" as const, skillId };
  const before = await client.rating.findFirstOrThrow({ where });
  await api.adminSave({ reviewId, ratings: [{ skillId, value: 0 }] });
  await api.adminSave({ reviewId, ratings: [original] });
  await api.issue({ reviewId });
  const after = await client.rating.findFirstOrThrow({ where });
  assert.deepEqual(after.sentAt, before.sentAt);
});
