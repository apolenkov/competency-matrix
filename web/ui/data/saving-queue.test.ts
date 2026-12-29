import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import type { RatingChange, SaveState } from "../../contract/sheet.ts";
import { createSavingQueue, type Failure, type SavingQueue } from "./saving-queue.ts";

const RETRY_MS = 3000;

interface Server {
  /**
  The failure of the next requests; null lets them through.
  */
  down: Failure | null;
  readonly guilty: Set<string>;
  readonly requests: RatingChange[][];
  readonly stored: Map<string, RatingChange>;
  readonly states: SaveState[];
  readonly refused: string[];
  /**
  Each request takes the first one and runs it while the request is on its way.
  */
  readonly during: (() => void)[];
}

function answer(server: Server, batch: readonly RatingChange[]): void {
  server.requests.push([...batch]);
  server.during.shift()?.();
  if (server.down !== null) throw new Error(server.down);
  if (batch.some(({ skillId }) => server.guilty.has(skillId))) throw new Error("refused");
  for (const change of batch) {
    server.stored.set(change.skillId, { ...server.stored.get(change.skillId), ...change });
  }
}

function start(context: TestContext): { server: Server; queue: SavingQueue } {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const server: Server = {
    down: null,
    guilty: new Set(),
    requests: [],
    stored: new Map(),
    states: [],
    refused: [],
    during: [],
  };
  const queue = createSavingQueue({
    save: async (batch) => {
      await Promise.resolve();
      answer(server, batch);
    },
    onState: (state) => {
      server.states.push(state);
    },
    failureOf: (error) => (error as Error).message as Failure,
    onRefused: (_error, skillId) => {
      server.refused.push(skillId);
    },
  });
  return { server, queue };
}

/**
setImmediate is not mocked, so it runs after all the pending promises.
*/
function settle(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve);
  });
}

test("without a connection everything stays and is sent again", async (context) => {
  const { server, queue } = start(context);
  server.down = "later";
  queue.add({ skillId: "a", value: 1 });
  await settle();
  assert.equal(queue.hasUnsaved(), true);
  assert.equal(server.states.at(-1), "failed");
  assert.equal(await queue.flush(), false);

  server.down = null;
  context.mock.timers.tick(RETRY_MS);
  await settle();
  assert.equal(queue.hasUnsaved(), false);
  assert.equal(server.states.at(-1), "saved");
  assert.deepEqual(server.stored.get("a"), { skillId: "a", value: 1 });
});

test("one refused skill of twenty is dropped and the others are saved", async (context) => {
  const { server, queue } = start(context);
  server.down = "later";
  for (let index = 0; index < 20; index += 1) {
    queue.add({ skillId: `s${index}`, value: 2 });
  }
  await settle();
  server.down = null;
  server.guilty.add("s10");
  server.requests.length = 0;

  assert.equal(await queue.flush(), false);
  assert.equal(server.requests[0]?.length, 20);
  assert.deepEqual(server.refused, ["s10"]);
  assert.equal(server.stored.size, 19);
  assert.equal(queue.hasUnsaved(), false);
  assert.equal(server.states.at(-1), "refused");
});

test("changes added in one go leave in one batch", async (context) => {
  const { server, queue } = start(context);
  queue.add({ skillId: "a", value: 2 });
  queue.add({ skillId: "b", value: 2 });
  queue.add({ skillId: "c", value: 2 });
  assert.equal(server.requests.length, 0, "the batch waits for the turn of the microtask");
  await settle();
  assert.equal(server.requests.length, 1);
  assert.deepEqual(
    server.requests[0]?.map(({ skillId }) => skillId),
    ["a", "b", "c"],
  );
});

test("a finished session keeps the batch until the person signs in", async (context) => {
  const { server, queue } = start(context);
  server.down = "signedOut";
  queue.add({ skillId: "a", value: 1 });
  queue.add({ skillId: "b", value: 2 });
  await settle();
  context.mock.timers.tick(RETRY_MS);
  await settle();
  assert.equal(server.states.at(-1), "signedOut");
  assert.equal(queue.hasUnsaved(), true);
  assert.deepEqual(server.refused, []);

  server.down = null;
  context.mock.timers.tick(RETRY_MS);
  await settle();
  assert.equal(server.states.at(-1), "saved");
  assert.equal(server.stored.size, 2);
  assert.equal(queue.hasUnsaved(), false);
});

test("an edit made during a send is sent after it", async (context) => {
  const { server, queue } = start(context);
  server.during.push(() => {
    queue.add({ skillId: "a", note: "later words" });
    assert.equal(queue.hasUnsaved(), true);
  });
  queue.add({ skillId: "a", value: 1 });
  await settle();
  assert.equal(server.requests.length, 2);
  assert.deepEqual(server.stored.get("a"), { skillId: "a", value: 1, note: "later words" });
  assert.equal(queue.hasUnsaved(), false);
});

test("fields the server has taken are not sent again", async (context) => {
  const { server, queue } = start(context);
  server.during.push(() => {
    queue.add({ skillId: "a", note: "an example" });
  });
  queue.add({ skillId: "a", value: 2 });
  await settle();
  assert.deepEqual(server.requests[1], [{ skillId: "a", note: "an example" }]);
  assert.equal(queue.hasUnsaved(), false);
});

test("a change that was mended during a refused send is not dropped", async (context) => {
  const { server, queue } = start(context);
  server.guilty.add("a");
  server.during.push(
    () => {
      queue.add({ skillId: "a", value: 2 });
    },
    () => {
      server.guilty.clear();
    },
  );
  queue.add({ skillId: "a", value: 1 });
  await settle();
  assert.deepEqual(server.refused, []);
  assert.deepEqual(server.stored.get("a"), { skillId: "a", value: 2 });
});

test("the waiting fields of one skill are joined", async (context) => {
  const { server, queue } = start(context);
  server.down = "later";
  queue.add({ skillId: "a", value: 1 });
  await settle();
  queue.add({ skillId: "a", note: "example" });
  queue.add({ skillId: "a", value: 3 });
  await settle();
  server.down = null;
  assert.equal(await queue.flush(), true);
  assert.deepEqual(server.requests.at(-1), [{ skillId: "a", value: 3, note: "example" }]);
});

test("there is something unsaved until the server answers", async (context) => {
  const { server, queue } = start(context);
  assert.equal(queue.hasUnsaved(), false);
  queue.add({ skillId: "a", value: 0 });
  assert.equal(queue.hasUnsaved(), true);
  assert.deepEqual(server.states, ["saving"], "said before the batch leaves");
  assert.equal(await queue.flush(), true);
  assert.equal(queue.hasUnsaved(), false);
});

test("a disposed queue stops the retry timer", async (context) => {
  const { server, queue } = start(context);
  server.down = "later";
  queue.add({ skillId: "a", value: 1 });
  await settle();
  assert.equal(server.requests.length, 1);
  queue.dispose();
  server.down = null;
  context.mock.timers.tick(RETRY_MS);
  await settle();
  assert.equal(server.requests.length, 1);
  assert.equal(server.states.at(-1), "failed");
});

test("a queue disposed during a failed send does not wake up again", async (context) => {
  const { server, queue } = start(context);
  server.down = "later";
  server.during.push(() => {
    queue.dispose();
  });
  queue.add({ skillId: "a", value: 1 });
  await settle();
  context.mock.timers.tick(RETRY_MS);
  await settle();
  assert.equal(server.requests.length, 1);
});

test("a lost answer is retried with the same fields and ends saved", async (context) => {
  const { server, queue } = start(context);
  server.down = "later";
  server.during.push(() => {
    // the server took the record, only the answer on the way back got lost
    server.stored.set("a", { skillId: "a", value: 0, note: "exact words" });
  });
  queue.add({ skillId: "a", value: 0, note: "exact words" });
  await settle();
  assert.equal(queue.hasUnsaved(), true);
  assert.equal(server.states.at(-1), "failed");
  assert.deepEqual(server.stored.get("a"), { skillId: "a", value: 0, note: "exact words" });

  server.down = null;
  context.mock.timers.tick(RETRY_MS);
  await settle();
  assert.deepEqual(server.requests[1], server.requests[0], "the retry repeats the same fields");
  assert.deepEqual(
    server.stored.get("a"),
    { skillId: "a", value: 0, note: "exact words" },
    "the zero and the exact text survived the second taking",
  );
  assert.equal(queue.hasUnsaved(), false);
  assert.equal(server.states.at(-1), "saved");
  assert.equal(await queue.flush(), true);
});

test("an edit during a retry wait reaches the server as the last values", async (context) => {
  const { server, queue } = start(context);
  server.down = "later";
  queue.add({ skillId: "a", value: 3, note: "old words" });
  await settle();
  assert.equal(server.states.at(-1), "failed");

  queue.add({ skillId: "a", note: "new words" });
  queue.add({ skillId: "a", value: null });
  await settle();
  assert.deepEqual(
    server.requests.at(-1),
    [{ skillId: "a", value: null, note: "new words" }],
    "the old value and the old words are not sent again",
  );

  server.down = null;
  const savedAll = queue.flush();
  assert.equal(queue.hasUnsaved(), true, "flush waits while the record is on its way");
  assert.equal(await savedAll, true);
  assert.deepEqual(server.stored.get("a"), { skillId: "a", value: null, note: "new words" });
  assert.equal(queue.hasUnsaved(), false);
  assert.equal(server.states.at(-1), "saved");
});
