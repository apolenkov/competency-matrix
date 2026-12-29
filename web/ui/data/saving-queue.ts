import type { RatingChange, SaveState } from "../../contract/sheet.ts";

const RETRY_MS = 3000;

/**
"later" passes by itself, "signedOut" passes after a sign-in, "refused" never passes.
*/
export type Failure = "signedOut" | "refused" | "later";

interface QueueSource {
  readonly save: (changes: readonly RatingChange[]) => Promise<void>;
  readonly onState: (state: SaveState) => void;
  readonly failureOf: (error: unknown) => Failure;
  /**
  Called once for every skill whose change is thrown away.
  */
  readonly onRefused: (error: unknown, skillId: string) => void;
}

export interface SavingQueue {
  readonly add: (change: RatingChange) => void;
  /**
  Resolves to true when the server has everything.
  */
  readonly flush: () => Promise<boolean>;
  readonly hasUnsaved: () => boolean;
  /**
  Stops the retry timer and lets no new one start when the screen goes away.
  */
  readonly dispose: () => void;
}

type Unsaved = Map<string, RatingChange>;
type Outcome = "saved" | Failure;

interface Work {
  readonly source: QueueSource;
  readonly unsaved: Unsaved;
}

/**
The fields that differ from what the server has just taken; null when there are none.
*/
function newer(current: RatingChange, sent: RatingChange): RatingChange | null {
  const taken = new Map<string, unknown>(Object.entries(sent));
  const left = Object.entries(current).filter(
    ([field, value]) => field !== "skillId" && taken.get(field) !== value,
  );
  return left.length === 0 ? null : { skillId: sent.skillId, ...Object.fromEntries(left) };
}

function settle(unsaved: Unsaved, sent: RatingChange): void {
  const current = unsaved.get(sent.skillId);
  if (current === undefined) return;
  const left = newer(current, sent);
  if (left === null) unsaved.delete(sent.skillId);
  else unsaved.set(sent.skillId, left);
}

/**
What was changed again while the batch was on its way stays unsaved.
*/
function forget(unsaved: Unsaved, batch: readonly RatingChange[]): void {
  for (const sent of batch) settle(unsaved, sent);
}

/**
A change made during the send is tried once more before anything is thrown away.
*/
function discard({ source, unsaved }: Work, change: RatingChange, error: unknown): Outcome {
  if (unsaved.get(change.skillId) !== change) return "saved";
  unsaved.delete(change.skillId);
  source.onRefused(error, change.skillId);
  return "refused";
}

/**
"split" asks to find the guilty skills of a refused batch.
*/
function judge(work: Work, batch: readonly RatingChange[], error: unknown): Outcome | "split" {
  const failure = work.source.failureOf(error);
  if (failure !== "refused") return failure;
  const [only, ...others] = batch;
  return only !== undefined && others.length === 0 ? discard(work, only, error) : "split";
}

async function attempt(work: Work, batch: readonly RatingChange[]): Promise<Outcome | "split"> {
  try {
    await work.source.save(batch);
  } catch (error) {
    return judge(work, batch, error);
  }
  forget(work.unsaved, batch);
  return "saved";
}

/**
These pass with time or a sign-in, so the changes stay and are sent again.
*/
function isRetried(outcome: Outcome | "split"): outcome is "later" | "signedOut" {
  return outcome === "later" || outcome === "signedOut";
}

interface Retry {
  readonly clear: () => void;
  readonly stop: () => void;
  readonly schedule: (outcome: Outcome, again: () => void) => void;
}

function createRetry(): Retry {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isStopped = false;
  return {
    clear: () => {
      clearTimeout(timer);
    },
    stop: () => {
      isStopped = true;
      clearTimeout(timer);
    },
    schedule: (outcome, again) => {
      if (isStopped || !isRetried(outcome)) return;
      timer = setTimeout(again, RETRY_MS);
    },
  };
}

async function saveCurrent(work: Work, skillId: string): Promise<Outcome | "split"> {
  const current = work.unsaved.get(skillId);
  return current === undefined ? "saved" : attempt(work, [current]);
}

async function saveOneByOne(work: Work, batch: readonly RatingChange[]): Promise<Outcome> {
  let result: Outcome = "saved";
  for (const { skillId } of batch) {
    const outcome = await saveCurrent(work, skillId);
    if (isRetried(outcome)) return outcome;
    if (outcome === "refused") result = outcome;
  }
  return result;
}

async function saveBatch(work: Work): Promise<Outcome> {
  const batch = work.unsaved.values().toArray();
  const outcome = await attempt(work, batch);
  return outcome === "split" ? saveOneByOne(work, batch) : outcome;
}

const STATE_OF: Readonly<Record<Outcome, SaveState>> = {
  saved: "saved",
  refused: "refused",
  later: "failed",
  signedOut: "signedOut",
};

async function saveAll(work: Work): Promise<Outcome> {
  work.source.onState("saving");
  let result: Outcome = "saved";
  while (work.unsaved.size > 0 && (result === "saved" || result === "refused")) {
    const outcome = await saveBatch(work);
    if (outcome !== "saved") result = outcome;
  }
  work.source.onState(STATE_OF[result]);
  return result;
}

/**
A bulk fill adds every row in one go: waiting for the turn of the microtask joins the whole
action into one batch instead of sending the first change alone.
*/
function batchTurn(flush: () => void): () => void {
  let isWaiting = false;
  return () => {
    if (isWaiting) return;
    isWaiting = true;
    queueMicrotask(() => {
      isWaiting = false;
      flush();
    });
  };
}

/**
The saving is said at once and not with the batch: in between the screen would still call the change saved.
*/
function take({ source, unsaved }: Work, change: RatingChange): void {
  unsaved.set(change.skillId, { ...unsaved.get(change.skillId), ...change });
  source.onState("saving");
}

/**
Keeps every change until the server confirms it; newer fields of a skill are laid over the waiting ones.
*/
export function createSavingQueue(source: QueueSource): SavingQueue {
  const unsaved: Unsaved = new Map();
  let running: Promise<boolean> | null = null;
  const retry = createRetry();
  const didFlush = (): Promise<boolean> => {
    retry.clear();
    if (running === null && unsaved.size === 0) return Promise.resolve(true);
    running ??= hasSavedAll();
    return running;
  };
  const hasSavedAll = async (): Promise<boolean> => {
    try {
      const outcome = await saveAll({ source, unsaved });
      retry.schedule(outcome, () => void didFlush());
      return outcome === "saved";
    } finally {
      running = null;
    }
  };
  const turn = batchTurn(() => void didFlush());
  return {
    add: (change) => {
      take({ source, unsaved }, change);
      turn();
    },
    flush: didFlush,
    hasUnsaved: () => unsaved.size > 0,
    dispose: retry.stop,
  };
}
