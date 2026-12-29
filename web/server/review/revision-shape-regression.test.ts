import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { GAP } from "../store/self-revisions.ts";
import { FILLING, person, training } from "./blind.fixtures.ts";
import { ownSheetWithHistory } from "./sheet-journal.ts";

test("a partial latest revision neither replaces live answers nor blocks the next edit", async (t) => {
  const client = await training(t);
  const viewer = person(FILLING);
  const api = callerOf(client, viewer);
  const read = async () => required(await ownSheetWithHistory(client, viewer));
  const { sheet, expected } = await read();
  const { reviewId, skills } = sheet;
  const kept = required(skills.find((item) => !item.isOptional)).id;
  const added = required(skills.find((item) => item.id !== kept)).id;
  await api.saveOwn({
    reviewId,
    expected,
    requestId: randomUUID(),
    ratings: [
      { skillId: kept, value: 0, note: "current" },
      { skillId: added, value: 2, note: "second" },
    ],
  });

  // The previous skill set lacks one row and disagrees on a shared skill.
  const current = await read();
  const entries = current.sheet.skills
    .filter(({ id }) => id !== added)
    .map(({ id, name, value, note }) =>
      id === kept
        ? { skillId: id, name, value: 3, note: "obsolete" }
        : { skillId: id, name, value, note },
    );
  const partial = await client.selfRevision.create({
    data: { reviewId, ownerId: FILLING, kind: "edit", entries },
  });
  const reopened = await read();
  assert.equal(reopened.expected, partial.id);
  assert.equal(reopened.revisions[0]?.problem, GAP);
  assert.deepEqual(reopened.sheet.skills, current.sheet.skills);

  const saved = await api.saveOwn({
    reviewId,
    expected: reopened.expected,
    requestId: randomUUID(),
    ratings: [{ skillId: added, note: "updated" }],
  });
  assert.deepEqual(saved.ids, [added]);
  assert.notEqual(saved.revisionId, partial.id);
  const after = await read();
  assert.equal(after.expected, saved.revisionId);
  assert.deepEqual(
    after.sheet.skills,
    current.sheet.skills.map((item) => (item.id === added ? { ...item, note: "updated" } : item)),
  );
  const preview = await api.compareOwn({
    reviewId,
    expected: after.expected,
    revisionId: partial.id,
  });
  assert.equal(preview.problem, GAP);
});
