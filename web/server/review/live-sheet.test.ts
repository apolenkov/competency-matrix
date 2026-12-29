import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { type TestContext } from "node:test";

import { required } from "../../../src/logic/required.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { GAP } from "../store/self-revisions.ts";
import {
  ADMIN,
  FILLING,
  FOREIGN,
  LEAD,
  person,
  talked,
  TALKING,
  training,
  WAITING,
  watched,
} from "./blind.fixtures.ts";
import { ownSheetWithHistory } from "./sheet-journal.ts";
import { leadSheet } from "./sheets.ts";

const CHANGED = /в другом окне/u;
const NOTE = "  synthetic, with spaces  ";

async function fresh(t: TestContext) {
  const client = await training(t);
  const viewer = person(FILLING);
  const api = callerOf(client, viewer);
  const read = async () => required(await ownSheetWithHistory(client, viewer));
  const { sheet, expected } = await read();
  const reviewId = sheet.reviewId;
  const skillId = required(
    sheet.skills.find((skill) => !skill.isOptional && skill.value === null),
  ).id;
  const patch = {
    reviewId,
    expected,
    requestId: randomUUID(),
    ratings: [{ skillId, value: 0, note: NOTE }],
  };
  return { client, viewer, api, read, reviewId, skillId, patch };
}

test("zero and the full example survive reopening, a retry and a note-only edit", async (t) => {
  const { api, read, patch, client, reviewId, skillId } = await fresh(t);
  const saved = await api.saveOwn(patch);
  const retried = await api.saveOwn(patch);
  assert.equal(retried.revisionId, saved.revisionId);
  const same = await api.saveOwn({ ...patch, requestId: randomUUID(), expected: saved.revisionId });
  assert.deepEqual(same.ids, []);
  const edited = await api.saveOwn({
    ...patch,
    requestId: randomUUID(),
    expected: saved.revisionId,
    ratings: [{ skillId, note: "new" }],
  });
  const { sheet, revisions, expected } = await read();
  assert.equal(expected, edited.revisionId);
  assert.equal(sheet.skills.find(({ id }) => id === skillId)?.value, 0);
  assert.deepEqual(
    revisions.map(({ kind }) => kind),
    ["edit", "edit", "start"],
  );
  const first = required(revisions[1]?.changes[0]);
  assert.equal(first.before.value, null);
  assert.equal(first.after.value, 0);
  assert.equal(first.after.note, NOTE);
  const latest = required(revisions[0]);
  assert.equal(latest.author, sheet.personName);
  assert.ok(Number.isFinite(Date.parse(latest.at)));
  const note = required(latest.changes[0]);
  assert.equal(note.before.note, NOTE);
  assert.equal(note.after.note, "new");
  const replay = await api.saveOwn(patch);
  assert.equal(replay.revisionId, saved.revisionId);
  await assert.rejects(api.saveOwn({ ...patch, ratings: [{ skillId, value: 2 }] }), CHANGED);
  await assert.rejects(api.saveOwn({ ...patch, expected }), CHANGED);
  assert.deepEqual(await read(), { sheet, revisions, expected });
  assert.equal(await client.sending.count({ where: { reviewId, side: "SELF" } }), 0);
});

test("a preview goes stale before confirmation and a restore can itself be undone", async (t) => {
  const { api, read, patch, skillId, reviewId } = await fresh(t);
  const { revisionId: expected } = await api.saveOwn(patch);
  const first = await read();
  const revisionId = required(first.revisions.at(-1)).id;
  const compared = await api.compareOwn({ reviewId, expected, revisionId });
  assert.equal(compared.changes[0]?.after.value, null);
  const next = await api.saveOwn({
    ...patch,
    requestId: randomUUID(),
    expected,
    ratings: [{ skillId, value: 2 }],
  });
  const action = {
    reviewId,
    expected,
    revisionId,
    requestId: randomUUID(),
    confirmed: true as const,
  };
  await assert.rejects(api.restoreOwn(action), CHANGED);
  const afterConflict = await read();
  assert.equal(afterConflict.sheet.skills.find(({ id }) => id === skillId)?.value, 2);
  const empty = await api.restoreOwn({ ...action, expected: next.revisionId });
  const retry = { ...action, expected: next.revisionId };
  const replayed = await api.restoreOwn(retry);
  assert.equal(replayed.revisionId, empty.revisionId);
  await assert.rejects(api.restoreOwn({ ...retry, revisionId: expected }), CHANGED);
  await assert.rejects(api.fillPrevious(retry), CHANGED);
  await assert.rejects(
    api.saveOwn({ ...patch, requestId: retry.requestId, expected: empty.revisionId }),
    CHANGED,
  );
  const snapshot = await read();
  assert.equal(snapshot.sheet.skills.find(({ id }) => id === skillId)?.value, null);
  assert.equal(snapshot.revisions[0]?.kind, "restore");
  assert.equal(snapshot.revisions.length, 4);
  await api.restoreOwn({
    ...action,
    requestId: randomUUID(),
    expected: empty.revisionId,
    revisionId: next.revisionId,
  });
  const afterUndo = await read();
  assert.equal(afterUndo.sheet.skills.find(({ id }) => id === skillId)?.value, 2);
});

test("other viewers never read the journal, including an admin and a blind lead", async (t) => {
  const { api, client, patch, reviewId } = await fresh(t);
  const { revisionId } = await api.saveOwn(patch);
  const target = { reviewId, expected: revisionId, revisionId };
  for (const viewer of [person(WAITING), ADMIN, LEAD]) {
    const observer = watched(client);
    const other = callerOf(observer.client, viewer);
    await assert.rejects(other.compareOwn(target), { message: FOREIGN });
    await assert.rejects(
      other.restoreOwn({ ...target, confirmed: true, requestId: randomUUID() }),
      { message: FOREIGN },
    );
    await assert.rejects(
      other.fillPrevious({ reviewId, expected: revisionId, requestId: randomUUID() }),
      { message: FOREIGN },
    );
    await assert.rejects(other.saveOwn(patch), { message: FOREIGN });
    assert.ok(observer.calls.every(({ model }) => model !== "SelfRevision"));
  }
  assert.ok(!JSON.stringify(await leadSheet(client, LEAD, reviewId)).includes(NOTE));
  await assert.rejects(api.save({ reviewId, ratings: patch.ratings }), { message: FOREIGN });
});

test("a partial old version is a gap, never a request to clear every answer", async (t) => {
  const { client, api, read, reviewId, skillId, patch } = await fresh(t);
  const { id: revisionId } = await client.selfRevision.create({
    data: { reviewId, ownerId: FILLING, kind: "start", entries: [] },
  });
  const { sheet } = await read();
  const entries = sheet.skills.map((item) => ({
    skillId: item.id,
    name: item.name,
    value: item.value,
    note: item.note,
  }));
  const partial = await client.selfRevision.create({
    data: { reviewId, ownerId: FILLING, kind: "start", entries: entries.slice(1) },
  });
  const current = await client.selfRevision.create({
    data: { reviewId, ownerId: FILLING, kind: "edit", entries },
  });
  const { revisionId: expected } = await api.saveOwn({ ...patch, expected: current.id });
  const input = { reviewId, expected, revisionId };
  const comparison = await api.compareOwn(input);
  assert.equal(comparison.problem, GAP);
  await assert.rejects(api.restoreOwn({ ...input, confirmed: true, requestId: randomUUID() }), {
    message: GAP,
  });
  const incomplete = await api.compareOwn({ ...input, revisionId: partial.id });
  assert.equal(incomplete.problem, GAP);
  const unchanged = await read();
  assert.equal(unchanged.revisions.find(({ id }) => id === partial.id)?.problem, GAP);
  const healthy = required(unchanged.revisions.find(({ id }) => id === current.id));
  assert.equal(healthy.problem, undefined);
  assert.deepEqual(healthy.changes, []);
  const target = { ...input, revisionId: current.id };
  const preview = await api.compareOwn(target);
  assert.equal(preview.problem, null);
  await api.restoreOwn({ ...target, confirmed: true, requestId: randomUUID() });
  const restored = await read();
  assert.deepEqual(restored.sheet.skills, sheet.skills);
  assert.equal(unchanged.sheet.skills.find(({ id }) => id === skillId)?.value, 0);
});

test("the role counts only while every required skill has an answer, including zero", async (t) => {
  const { client, api, read, reviewId, skillId, patch } = await fresh(t);
  const sent = () =>
    client.rating.count({ where: { reviewId, side: "SELF", sentAt: { not: null } } });
  const { revisionId: expected } = await api.saveOwn(patch);
  assert.equal(await sent(), 0);
  const current = await read();
  const requiredSkills = current.sheet.skills.filter((item) => !item.isOptional);
  const ratings = requiredSkills.map(({ id }) => ({ skillId: id, value: 0 }));
  const all = await api.saveOwn({ reviewId, expected, requestId: randomUUID(), ratings });
  assert.ok((await sent()) >= requiredSkills.length);
  const complete = await read();
  assert.equal(complete.sheet.skills.find(({ id }) => id === skillId)?.note, NOTE);
  assert.ok(!JSON.stringify(await leadSheet(client, LEAD, reviewId)).includes(NOTE));
  await api.saveOwn({
    reviewId,
    expected: all.revisionId,
    requestId: randomUUID(),
    ratings: [{ skillId, value: null }],
  });
  assert.equal(await sent(), 0);
});

test("a closed period rejects edits and its immutable revisions cannot be altered", async (t) => {
  const { client, api, patch, reviewId } = await fresh(t);
  const { revisionId: expected } = await api.saveOwn(patch);
  const { periodId } = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  await callerOf(client, ADMIN).closePeriod({ periodId });
  await assert.rejects(api.saveOwn({ ...patch, expected, requestId: randomUUID() }), /подведены/u);
  await assert.rejects(
    client.selfRevision.update({ where: { id: expected }, data: { entries: [] } }),
    /written once/u,
  );
  await assert.rejects(client.selfRevision.delete({ where: { id: expected } }), /written once/u);
});

test("fill copies an earlier zero, preserves edits and accepts a retry only once", async (t) => {
  const { client, api, patch, reviewId, skillId, read } = await fresh(t);
  const { revisionId: expected } = await api.saveOwn(patch);
  const edited = await read();
  const blanks = edited.sheet.skills.filter((row) => row.value === null);
  const empty = required(blanks[0]);
  const skipped = required(blanks[1]);
  const earlier = await client.review.findFirstOrThrow({
    where: { personId: FILLING, period: { closedAt: { not: null } } },
  });
  const where = { reviewId: earlier.id, side: "SELF" } as const;
  for (const [id, value, draft] of [
    [empty.id, 0, false],
    [skillId, 3, false],
    [skipped.id, 2, true],
  ] as const) {
    const key = { ...where, skillId: id };
    const data = { value, sentAt: draft ? null : new Date() };
    await client.rating.upsert({
      where: { reviewId_skillId_side: key },
      create: { ...key, ...data },
      update: data,
    });
  }
  const input = { reviewId, expected, requestId: randomUUID() };
  const result = await api.fillPrevious(input);
  assert.ok(result.ids.includes(empty.id));
  assert.ok(!result.ids.includes(skillId));
  assert.ok(!result.ids.includes(skipped.id));
  const after = await read();
  assert.equal(after.sheet.skills.find((row) => row.id === empty.id)?.value, 0);
  assert.equal(after.sheet.skills.find((row) => row.id === skillId)?.value, 0);
  assert.equal(after.sheet.skills.find((row) => row.id === skillId)?.note, NOTE);
  const repeated = await api.fillPrevious(input);
  assert.equal(repeated.revisionId, result.revisionId);
  await assert.rejects(
    api.saveOwn({ ...patch, expected: result.revisionId, requestId: input.requestId }),
    CHANGED,
  );
  await assert.rejects(api.fillPrevious({ ...input, requestId: randomUUID() }), CHANGED);
  const reopened = await read();
  assert.deepEqual(reopened.revisions, after.revisions);
});

test("personal edits and restore during a talk leave the discussion answers intact", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  const viewer = person(TALKING);
  const api = callerOf(client, viewer);
  const read = async () => required(await ownSheetWithHistory(client, viewer));
  const { sheet, expected } = await read();
  const answers = () => client.rating.findMany({ where: { reviewId } });
  const before = await answers();
  const edit = await api.saveOwn({
    reviewId,
    expected,
    requestId: randomUUID(),
    ratings: [{ skillId: required(sheet.skills[0]).id, note: NOTE }],
  });
  const current = await read();
  assert.equal(current.sheet.skills[0]?.note, NOTE);
  assert.deepEqual(await answers(), before);
  await api.restoreOwn({
    reviewId,
    expected: edit.revisionId,
    revisionId: required(current.revisions.at(-1)).id,
    requestId: randomUUID(),
    confirmed: true,
  });
  const restored = await read();
  assert.deepEqual(restored.sheet.skills, sheet.skills);
  assert.deepEqual(await answers(), before);
});
