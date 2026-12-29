import assert from "node:assert/strict";
import test from "node:test";

import { createRevisionSave, type RevisionBatch } from "./revision-save.ts";

type Save = ReturnType<typeof createRevisionSave>;

interface Harness {
  readonly batches: RevisionBatch[];
  readonly accepted: string[];
  /**
  The errors the next write calls throw; an empty list lets a call through.
  */
  readonly errors: Error[];
  /**
  When true every write is refused, whatever the list holds.
  */
  alwaysRefused: boolean;
  /**
  What expected() answers with; tests change it between the calls.
  */
  expected: string;
}

function write(harness: Harness, batch: RevisionBatch): Promise<string> {
  harness.batches.push(batch);
  if (harness.alwaysRefused) return Promise.reject(new Error("refused"));
  const error: Error | undefined = harness.errors.shift();
  return error === undefined
    ? Promise.resolve(`receipt-${String(harness.batches.length)}`)
    : Promise.reject(error);
}

function start(): { readonly harness: Harness; readonly save: Save } {
  const harness: Harness = {
    batches: [],
    accepted: [],
    errors: [],
    alwaysRefused: false,
    expected: "rev-1",
  };
  const save = createRevisionSave({
    expected: () => harness.expected,
    accept: (id) => {
      harness.accepted.push(id);
      harness.expected = id;
    },
    write: (batch) => write(harness, batch),
    isRefused: (error) => error instanceof Error && error.message === "refused",
  });
  return { harness, save };
}

test("a failed save is repeated with the same requestId", async () => {
  const { harness, save } = start();
  harness.errors.push(new Error("offline"));
  await assert.rejects(() => save([{ skillId: "b", value: 1 }]));
  assert.deepEqual(harness.accepted, [], "nothing is accepted while the write failed");

  await save([{ skillId: "b", value: 1 }]);
  assert.equal(harness.batches.length, 2, "only two calls to write");
  assert.equal(harness.batches[1]?.requestId, harness.batches[0]?.requestId);
  assert.equal(harness.batches[1]?.expected, "rev-1");
  assert.deepEqual(harness.accepted, ["receipt-2"]);
});

test("a new edit goes out after the old batch was repeated identically", async () => {
  const { harness, save } = start();
  harness.errors.push(new Error("offline"));
  await assert.rejects(() => save([{ skillId: "a", value: 0, note: "first words" }]));

  await save([{ skillId: "a", value: null, note: "new words" }]);

  assert.equal(harness.batches.length, 3);
  assert.deepEqual(harness.batches[1], harness.batches[0], "the old batch goes out identically");
  assert.notEqual(harness.batches[2]?.requestId, harness.batches[0]?.requestId);
  assert.equal(harness.batches[2]?.expected, "receipt-2", "the new batch reads expected() again");
  assert.deepEqual(harness.batches[2].ratings, [{ skillId: "a", value: null, note: "new words" }]);
  assert.deepEqual(harness.accepted, ["receipt-2", "receipt-3"]);
});

test("a refused batch is dropped and the next edit does not repeat it", async () => {
  const { harness, save } = start();
  harness.alwaysRefused = true;
  await assert.rejects(() => save([{ skillId: "a", value: 1 }]));

  harness.expected = "rev-2";
  await assert.rejects(() => save([{ skillId: "a", value: 2 }]));

  assert.equal(harness.batches.length, 2, "the dropped batch is never sent again");
  assert.notEqual(harness.batches[1]?.requestId, harness.batches[0]?.requestId);
  assert.equal(harness.batches[1]?.expected, "rev-2");
  assert.deepEqual(harness.batches[1].ratings, [{ skillId: "a", value: 2 }]);
  assert.deepEqual(harness.accepted, [], "a refused write accepts nothing");
});

test("two lost replies keep the first id until the last change can use its receipt", async () => {
  const { harness, save } = start();
  harness.errors.push(new Error("offline"), new Error("offline"));
  await assert.rejects(save([{ skillId: "a", value: 1 }]));
  await assert.rejects(save([{ skillId: "a", value: 2 }]));
  await save([{ skillId: "a", value: 3 }]);
  const sent = harness.batches;
  assert.deepEqual(
    sent.map((batch) => batch.ratings[0]?.value),
    [1, 1, 1, 3],
  );
  assert.deepEqual(sent[0], sent[1]);
  assert.deepEqual(sent[0], sent[2]);
  assert.notEqual(sent[3]?.requestId, sent[0]?.requestId);
  assert.equal(sent[3]?.expected, "receipt-3");
});

test("a lost reply in one tab cannot undo a later edit in another tab", async () => {
  const receipts = new Map<string, string>();
  const written: string[] = [];
  const stale = new Error("stale");
  const lost = new Error("reply lost");
  let current = "initial";
  function writeBatch(batch: RevisionBatch): Promise<string> {
    const receipt = receipts.get(batch.requestId);
    if (receipt !== undefined) return Promise.resolve(receipt);
    if (batch.expected !== current) return Promise.reject(stale);
    const note = batch.ratings[0]?.note;
    assert.ok(note);
    written.push(note);
    current = note;
    receipts.set(batch.requestId, current);
    return written.length === 1 ? Promise.reject(lost) : Promise.resolve(current);
  }

  function editor(): Save {
    let seen = current;
    return createRevisionSave({
      expected: () => seen,
      accept: (id) => {
        seen = id;
      },
      write: writeBatch,
      isRefused: (error) => error === stale,
    });
  }

  const first = editor();
  const edit = [{ skillId: "a", note: "first" }];
  await assert.rejects(first(edit), (error: unknown) => error === lost);
  const second = editor();
  await second([{ skillId: "a", note: "next" }]);
  await first(edit);
  await assert.rejects(
    first([{ skillId: "a", note: "third" }]),
    (error: unknown) => error === stale,
  );
  assert.deepEqual(written, ["first", "next"]);
  assert.equal(current, "next");
});
