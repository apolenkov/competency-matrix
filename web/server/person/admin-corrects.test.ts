// The administrator corrects the tech lead and themselves, and rates in place of a silent tech lead.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { AdminRow } from "../../contract/admin.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  LEAD,
  person,
  rateAs,
  refusal,
  reviewOf,
  skillsForLead,
  TALKING,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";
import { resultSheet } from "../review/result-sheet.ts";
import { selfSheet } from "../review/sheets.ts";

type Client = Awaited<ReturnType<typeof training>>;

const NOT_RATED = "Лид ещё не отправил оценки по всем главным навыкам";

async function markOf(client: Client, reviewId: string, skillId: string) {
  const { skills } = await ratingsView(client, ADMIN, reviewId);
  return skills.find(({ id }) => id === skillId)?.lead;
}

test("one corrected mark goes over the lead's one, and can be corrected again", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const reviewId = await reviewOf(client, TALKING);
  const { skills } = await api.adminSheetOf({ personId: TALKING });
  const { id: skillId, value } = required(skills.find(({ value: mark }) => (mark ?? 0) > 1));
  const bar = async () => {
    const { administrator } = await api.adminSheetOf({ personId: TALKING });
    return administrator;
  };
  assert.deepEqual(await bar(), { unsent: [], sentAt: null, lastSentAt: null });
  await api.adminSave({ reviewId, ratings: [{ skillId, value: 0 }] });
  assert.deepEqual(await bar(), { unsent: [skillId], sentAt: null, lastSentAt: null });
  await api.adminSend({ reviewId, skillIds: [skillId] });
  assert.equal(await markOf(client, reviewId, skillId), 0);
  const sentBar = await bar();
  assert.match(sentBar?.sentAt ?? "", /^\d{4}-\d\d-\d\dT/u);
  const again = await api.adminSheetOf({ personId: TALKING });
  assert.ok(
    again.skills.every(({ sent }) => !sent),
    "nothing is locked for the administrator",
  );

  // A new draft does not count until it is sent; the lead's mark stands meanwhile.
  await api.adminSave({ reviewId, ratings: [{ skillId, value: 1 }] });
  assert.equal(await client.adminUndo.count({ where: { reviewId, skillId } }), 1);
  assert.equal(await client.ratingChange.count({ where: { reviewId, skillId, side: "ADMIN" } }), 0);
  const lastSentAt = required(sentBar).sentAt;
  assert.deepEqual(await bar(), { unsent: [skillId], sentAt: null, lastSentAt });
  // The undone change brings the earlier sending back, and nothing passes for a newer one.
  await api.adminSave({ reviewId, ratings: [{ skillId, value: 0 }] });
  assert.deepEqual(await bar(), { unsent: [], sentAt: lastSentAt, lastSentAt });
  assert.equal(await client.adminUndo.count({ where: { reviewId, skillId } }), 0);
  await api.adminSave({ reviewId, ratings: [{ skillId, value: 1 }] });
  assert.equal(await markOf(client, reviewId, skillId), value);
  await api.adminSend({ reviewId, skillIds: [skillId] });
  assert.equal(await markOf(client, reviewId, skillId), 1);
  const events = { action: "RATE_AS_ADMIN", targetId: TALKING } as const;
  assert.equal(await client.auditEvent.count({ where: events }), 2);
  await api.adminSave({ reviewId, ratings: [{ skillId, cannotRate: true }] });
  await api.adminSave({ reviewId, ratings: [{ skillId, cannotRate: false, value: null }] });
  assert.equal(await markOf(client, reviewId, skillId), value);
});

test("the sheet of the administrator shows what the lead has sent, not the drafts", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const reviewId = await reviewOf(client, WAITING);
  const { main, rest } = await skillsForLead(client, reviewId);
  await rateAs(client, reviewId, main);
  const filled = async (): Promise<string[]> => {
    const { skills } = await api.adminSheetOf({ personId: WAITING });
    return skills
      .filter(({ value, cannotRate, note }) => value !== null || (cannotRate && note !== ""))
      .map(({ id }) => id);
  };
  assert.deepEqual(await filled(), []);
  const silent = required(rest[0]);
  const lead = callerOf(client, LEAD);
  await lead.save({ reviewId, ratings: [{ skillId: silent, cannotRate: true, note: "Не видел" }] });
  await lead.send({ reviewId, skillIds: [...main, silent] });
  assert.deepEqual(new Set(await filled()), new Set([...main, silent]));
});

test("the sheet of the administrator names the reviewer whose place is taken", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const named = async (personId: string) => {
    const { inPlaceOf } = await api.adminSheetOf({ personId });
    return inPlaceOf;
  };
  assert.equal(await named(WAITING), "Виктор Озеров");
  const id = await reviewOf(client, WAITING);
  await client.review.update({ where: { id }, data: { reviewerId: null } });
  assert.equal(await named(WAITING), null, "nobody is assigned");
  await client.review.update({ where: { id }, data: { reviewerId: ADMIN.personId } });
  assert.equal(await named(WAITING), undefined, "the own check stands in for nobody");
});

async function rowFor(client: Client, viewer: typeof ADMIN, reviewId: string): Promise<AdminRow> {
  const { people } = await adminSheet(client, viewer, "read");
  return required(people.find((row) => row.reviewId === reviewId));
}

test("the rating in place of a silent tech lead leads to the talk and the result", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const reviewId = await reviewOf(client, WAITING);
  assert.equal(await refusal(api.openTalk({ reviewId })), NOT_RATED);
  const { main } = await skillsForLead(client, reviewId);
  const blind = await rowFor(client, ADMIN_LEAD, reviewId);
  const own = await selfSheet(client, person(WAITING));
  await api.adminSave({ reviewId, ratings: main.map((skillId) => ({ skillId, value: 2 })) });
  const drafted = await rowFor(client, ADMIN, reviewId);
  assert.deepEqual([drafted.stage, drafted.points], ["waiting", null]);
  await api.adminSend({ reviewId, skillIds: main });

  const row = await rowFor(client, ADMIN, reviewId);
  assert.equal(row.stage, "talking");
  assert.notEqual(row.points, null);
  const { skills } = await ratingsView(client, ADMIN, reviewId);
  const marks = skills.filter(({ id }) => main.includes(id)).map(({ lead }) => lead);
  assert.deepEqual(new Set(marks), new Set([2]));
  // Neither a blind administrator nor the person learns that the administrator has rated.
  assert.deepEqual(await rowFor(client, ADMIN_LEAD, reviewId), blind);
  assert.deepEqual(await selfSheet(client, person(WAITING)), own);

  await api.openTalk({ reviewId });
  await api.issue({ reviewId });
  const issued = await resultSheet(client, ADMIN, reviewId);
  assert.equal(issued.score.points, row.points);
});

test("clearing an override shows the effective sent number again", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const reviewId = await reviewOf(client, TALKING);
  const read = async () => api.adminSheetOf({ personId: TALKING });
  const sent = await client.rating.findFirstOrThrow({
    where: { reviewId, side: "LEAD", sentAt: { not: null }, cannotRate: false },
  });
  await client.rating.update({
    where: { reviewId_skillId_side: { reviewId, skillId: sent.skillId, side: "LEAD" } },
    data: { value: 2 },
  });
  const before = await read();
  const { id: skillId, value } = required(before.skills.find((row) => row.id === sent.skillId));
  assert.equal(value, 2);
  await api.adminSave({ reviewId, ratings: [{ skillId, value: 1 }] });
  const changed = await read();
  assert.equal(changed.skills.find((skill) => skill.id === skillId)?.value, 1);
  await api.adminSave({ reviewId, ratings: [{ skillId, value: null }] });
  const after = await read();
  const cleared = required(after.skills.find((skill) => skill.id === skillId));
  assert.equal(cleared.value, value);
  assert.equal(cleared.note, "");
  assert.equal(cleared.value, await markOf(client, reviewId, skillId));
  assert.deepEqual(after.administrator?.unsent, []);
});
