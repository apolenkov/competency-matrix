// The queue and the server meet here: a failed request can be replaced before it ever arrives.
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { required } from "../../src/logic/required.ts";
import type { RatingChange, SaveState } from "../contract/sheet.ts";
import { journalEntries } from "../server/admin/journal.ts";
import { ratingsView } from "../server/admin/ratings-view.ts";
import { callerOf } from "../server/api/caller.fixtures.ts";
import { personCard } from "../server/person/card-view.ts";
import { leadPerson } from "../server/person/lead-view.ts";
import { myJournal } from "../server/person/my-card.ts";
import {
  ADMIN,
  FILLING,
  LEAD,
  person,
  talked,
  TALKING,
  training,
} from "../server/review/blind.fixtures.ts";
import { leadSheet, selfSheet } from "../server/review/sheets.ts";
import { lockCatalog } from "../server/store/catalog-seed.ts";
import { createSavingQueue } from "../ui/data/saving-queue.ts";

async function setup(t: TestContext) {
  const client = await training(t);
  const reviewId = await talked(client);
  const api = callerOf(client, ADMIN);
  const sheet = await api.adminSheetOf({ personId: TALKING });
  const lead = required(sheet.skills.find(({ value }) => value !== null));
  const skillId = lead.id;
  const where = { reviewId, skillId, side: "ADMIN" as const };
  const save = (patch: Omit<RatingChange, "skillId">) =>
    api.adminSave({ reviewId, ratings: [{ skillId, ...patch }] });
  return { client, reviewId, api, lead, skillId, where, save };
}

for (const action of ["erase a note", "repeat the lead mark"]) {
  test(`the first admin save creates no draft when asked to ${action}`, async (t) => {
    const { client, reviewId, api, lead, where, save } = await setup(t);
    await save(action === "erase a note" ? { note: "" } : { value: lead.value });
    assert.equal(await client.rating.count({ where }), 0);
    assert.equal(await client.ratingChange.count({ where }), 0);
    assert.equal(await client.adminUndo.count({ where: { reviewId, skillId: where.skillId } }), 0);
    const sheet = await api.adminSheetOf({ personId: TALKING });
    assert.deepEqual(sheet.administrator, { unsent: [], sentAt: null, lastSentAt: null });
    await api.issue({ reviewId });
  });
}

test("undo during an outage reaches the server as one unchanged admin save", async (t) => {
  const { client, reviewId, api, lead, skillId, where } = await setup(t);
  const delivered: RatingChange[][] = [];
  const states: SaveState[] = [];
  let isOffline = true;
  const queue = createSavingQueue({
    save: async (ratings) => {
      if (isOffline) throw new Error("offline");
      delivered.push([...ratings]);
      await api.adminSave({ reviewId, ratings: [...ratings] });
    },
    failureOf: () => "later",
    onState: (state) => {
      states.push(state);
    },
    onRefused: () => assert.fail("unexpected refusal"),
  });
  t.after(queue.dispose);
  queue.add({ skillId, value: lead.value === 0 ? 1 : 0, cannotRate: false });
  assert.equal(await queue.flush(), false);
  assert.equal(states.at(-1), "failed");
  queue.add({ skillId, value: lead.value });
  isOffline = false;
  assert.equal(await queue.flush(), true);
  assert.equal(states.at(-1), "saved");
  assert.deepEqual(delivered, [[{ skillId, value: lead.value, cannotRate: false }]]);
  assert.equal(await client.rating.count({ where }), 0);
  await api.issue({ reviewId });
});

test("undo restores the last admin sending and consumes the saved answer", async (t) => {
  const { client, reviewId, skillId, where, save } = await setup(t);
  const at = new Date();
  await client.adminUndo.create({
    data: { reviewId, skillId, authorId: ADMIN.personId, value: 2, note: "Вторая", sentAt: at },
  });
  await save({ value: 0, note: "Черновик" });
  await save({ value: 2, note: "Вторая" });
  const restored = await client.rating.findFirstOrThrow({ where });
  assert.deepEqual(restored.sentAt, at);
  assert.equal(await client.adminUndo.count({ where: { reviewId, skillId } }), 0);
});

test("undo by a second administrator restores the author, refusal, reason and time", async (t) => {
  const { client, api, reviewId, skillId, where, save } = await setup(t);
  await api.setAdmin({ personId: FILLING, isAdmin: true, changesSeen: 0 });
  const other = callerOf(client, person(FILLING, { isAdmin: true }));
  const refusal = { skillId, value: null, cannotRate: true, note: "Не работали вместе" };
  await save(refusal);
  await api.adminSend({ reviewId, skillIds: [skillId] });
  const select = { authorId: true, sentAt: true, value: true, cannotRate: true, note: true };
  const before = await client.rating.findFirstOrThrow({ where, select });
  assert.equal(before.authorId, ADMIN.personId);
  assert.ok(before.sentAt);
  await other.adminSave({ reviewId, ratings: [refusal] });
  assert.equal(await client.ratingChange.count({ where }), 0);
  assert.equal(await client.adminUndo.count({ where: { reviewId, skillId: where.skillId } }), 0);
  await other.adminSave({ reviewId, ratings: [{ skillId, value: 1, note: "" }] });
  const draft = await client.rating.findFirstOrThrow({ where });
  assert.equal(draft.authorId, FILLING);
  assert.equal(draft.sentAt, null);
  await other.adminSave({ reviewId, ratings: [refusal] });
  assert.deepEqual(await client.rating.findFirstOrThrow({ where, select }), before);
  await api.issue({ reviewId });
});

test("admin history never appears as a correction or in the lead and employee views", async (t) => {
  const { client, api, reviewId, skillId, where, save } = await setup(t);
  // The first look of an administrator fills the catalogue, the explanations of the sheet included.
  await client.$transaction((store) => lockCatalog(store));
  const employee = person(TALKING);
  const visible = async () => [
    await leadSheet(client, LEAD, reviewId),
    await leadPerson(client, LEAD, TALKING),
    await selfSheet(client, employee),
    await myJournal(client, employee),
    await myJournal(client, LEAD),
  ];
  const before = await visible();
  const general = () => journalEntries(client, ADMIN, { personId: TALKING });
  const initial = await general();
  await save({ value: 1, note: "Своё наблюдение" });
  assert.deepEqual(await visible(), before);
  assert.deepEqual(await general(), initial);
  await api.adminSend({ reviewId, skillIds: [skillId] });
  const sent = await general();
  assert.equal(sent.length, initial.length + 1);
  assert.deepEqual(await visible(), before);
  const personal = await myJournal(client, ADMIN);
  const card = await personCard(client, ADMIN, TALKING);
  await save({ value: 2, note: "Черновик" });
  assert.equal(await client.adminUndo.count({ where: { reviewId, skillId } }), 1);
  assert.equal(await client.ratingChange.count({ where }), 0);
  assert.deepEqual(await visible(), before);
  assert.deepEqual(await general(), sent);
  // The author alone reads of the draft, and only in their own journal.
  const [draft, ...earlier] = await myJournal(client, ADMIN);
  assert.match(draft?.what ?? "", /^черновик: /u);
  assert.deepEqual(earlier, personal);
  const after = await personCard(client, ADMIN, TALKING);
  assert.deepEqual(after.view.journal, card.view.journal);
  const view = await ratingsView(client, ADMIN, reviewId);
  assert.deepEqual(view.changes, []);
});
