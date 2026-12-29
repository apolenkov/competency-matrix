import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { createPendingNotes } from "./use-drafts.ts";

const NOTE_DELAY_MS = 600;

function started(
  context: TestContext,
  onWaiting: (isWaiting: boolean) => void = context.mock.fn(),
): ReturnType<typeof createPendingNotes> {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  return createPendingNotes(onWaiting);
}

test("the screen learns that an example waits until the last one has gone", (context) => {
  let isWaiting = false;
  const notes = started(context, (next) => {
    isWaiting = next;
  });
  const seenAtSend: boolean[] = [];
  const send = (): void => {
    seenAtSend.push(isWaiting);
  };
  notes.wait("a", send);
  notes.wait("b", send);
  assert.equal(isWaiting, true);
  notes.flush("a");
  assert.equal(isWaiting, true);
  context.mock.timers.tick(NOTE_DELAY_MS);
  assert.equal(isWaiting, false);
  assert.deepEqual(seenAtSend, [true, false]);
  notes.wait("c", send);
  notes.drop("c");
  assert.equal(isWaiting, false);
});

test("a waiting example is flagged as pending until its pause ends", (context) => {
  const notes = started(context);
  let sent = 0;
  assert.equal(notes.hasPending(), false);
  notes.wait("a", () => {
    sent += 1;
  });
  assert.equal(notes.hasPending(), true);
  context.mock.timers.tick(NOTE_DELAY_MS - 1);
  assert.equal(notes.hasPending(), true);
  context.mock.timers.tick(1);
  assert.equal(sent, 1);
  assert.equal(notes.hasPending(), false);
});

function waitingPair(context: TestContext): { notes: ReturnType<typeof started>; sent: string[] } {
  const notes = started(context);
  const sent: string[] = [];
  notes.wait("a", () => {
    sent.push("a");
  });
  notes.wait("b", () => {
    sent.push("b");
  });
  return { notes, sent };
}

test("flushing and dropping waiting examples clear the pending flag", (context) => {
  const { notes, sent } = waitingPair(context);
  notes.flushAll();
  assert.deepEqual(sent, ["a", "b"]);
  assert.equal(notes.hasPending(), false);
  notes.wait("c", () => {
    sent.push("c");
  });
  notes.drop("c");
  assert.equal(notes.hasPending(), false);
  context.mock.timers.tick(NOTE_DELAY_MS);
  assert.deepEqual(sent, ["a", "b"]);
});

test("waiting the same example again drops the first send and starts a full new pause", (context) => {
  const notes = started(context);
  const sent: string[] = [];
  notes.wait("a", () => {
    sent.push("first");
  });
  context.mock.timers.tick(NOTE_DELAY_MS - 1);
  notes.wait("a", () => {
    sent.push("second");
  });
  context.mock.timers.tick(NOTE_DELAY_MS - 1);
  assert.deepEqual(sent, []);
  context.mock.timers.tick(1);
  assert.deepEqual(sent, ["second"]);
  context.mock.timers.tick(NOTE_DELAY_MS);
  assert.deepEqual(sent, ["second"]);
});

test("flushing one example sends it once while the other keeps its own pause", (context) => {
  const { notes, sent } = waitingPair(context);
  notes.wait("a", () => {
    sent.push("a again");
  });
  notes.flush("b");
  assert.deepEqual(sent, ["b"]);
  context.mock.timers.tick(NOTE_DELAY_MS - 1);
  assert.deepEqual(sent, ["b"]);
  context.mock.timers.tick(1);
  assert.deepEqual(sent, ["b", "a again"]);
  context.mock.timers.tick(NOTE_DELAY_MS);
  assert.deepEqual(sent, ["b", "a again"]);
});
