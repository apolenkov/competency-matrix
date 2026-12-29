// Words of the administrator alone keep the answer of the tech lead they are written about.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { ADMIN, LEAD, shortCourse, training, WAITING } from "../review/blind.fixtures.ts";

const WORDS = "Видел сам";
const REASON = "Не работали вместе";

test("a note over a sent mark or over «cannot rate» of the lead keeps it and can be sent", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const { reviewId, main, rest } = await shortCourse(client);
  const [marked, silent] = [required(main[0]), required(rest[0])];
  const lead = callerOf(client, LEAD);
  await lead.save({ reviewId, ratings: [{ skillId: silent, cannotRate: true, note: REASON }] });
  await lead.send({ reviewId, skillIds: [silent] });
  const skillIds = [marked, silent];
  await api.adminSave({ reviewId, ratings: skillIds.map((skillId) => ({ skillId, note: WORDS })) });
  const { skills, administrator } = await api.adminSheetOf({ personId: WAITING });
  const answers = skillIds.map((skillId) => {
    const { value, cannotRate, note } = required(skills.find(({ id }) => id === skillId));
    return [value, cannotRate, note];
  });
  assert.deepEqual(answers, [
    [1, false, WORDS],
    [null, true, WORDS],
  ]);
  assert.deepEqual(new Set(administrator?.unsent), new Set(skillIds));
  await api.adminSend({ reviewId, skillIds });
});

test("a mark of the administrator replaces the lead's answer, and a draft of the lead is not taken", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const { reviewId, main, rest } = await shortCourse(client);
  const [marked, drafted, silent] = [required(main[0]), required(rest[0]), required(rest[1])];
  const lead = callerOf(client, LEAD);
  await lead.save({ reviewId, ratings: [{ skillId: silent, cannotRate: true, note: REASON }] });
  await lead.send({ reviewId, skillIds: [silent] });
  await lead.save({ reviewId, ratings: [{ skillId: drafted, value: 3 }] });
  await api.adminSave({
    reviewId,
    ratings: [
      { skillId: marked, value: null },
      { skillId: drafted, note: WORDS },
      { skillId: silent, value: 2 },
    ],
  });
  const rows = await client.rating.findMany({ where: { reviewId, side: "ADMIN" } });
  const answerOf = (skillId: string) => {
    const { value, cannotRate, note } = required(rows.find((row) => row.skillId === skillId));
    return [value, cannotRate, note];
  };
  assert.deepEqual(answerOf(marked), [null, false, ""]);
  assert.deepEqual(answerOf(drafted), [null, false, WORDS]);
  assert.deepEqual(answerOf(silent), [2, false, ""]);
});

test("the hidden words of the lead about a mark are no reason for «cannot rate» of the administrator", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const { reviewId, rest } = await shortCourse(client);
  const skillId = required(rest[0]);
  const lead = callerOf(client, LEAD);
  await lead.save({ reviewId, ratings: [{ skillId, value: 2, note: REASON }] });
  await lead.send({ reviewId, skillIds: [skillId] });
  await api.adminSave({ reviewId, ratings: [{ skillId, value: null, cannotRate: true }] });
  const { skills } = await api.adminSheetOf({ personId: WAITING });
  const { cannotRate, note } = required(skills.find(({ id }) => id === skillId));
  assert.deepEqual([cannotRate, note], [true, ""]);
  await assert.rejects(api.adminSend({ reviewId, skillIds: [skillId] }));
});
