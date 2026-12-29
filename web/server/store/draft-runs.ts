/**
The work on a draft for the journal of its author: one row for a stretch without a long break. Nobody else reads it.
*/
import type { DraftRun } from "../../generated/client.ts";
import type { Store } from "./database.ts";
import type { Author, Side } from "./ratings.ts";
import { readSends } from "./sends.ts";

const BREAK_MS = 1_800_000;

/**
An administrator drafts on a side of their own.
*/
interface DraftAuthor extends Omit<Author, "side"> {
  readonly side: Side | "ADMIN";
}

/**
What an administrator sends is told by a decision and not by a row of the sends.
*/
async function isSentSince(
  store: Store,
  { reviewId, side }: DraftAuthor,
  since: Date,
): Promise<boolean> {
  const where = { reviewId, at: { gte: since } };
  if (side === "ADMIN") {
    return (await store.auditEvent.count({ where: { ...where, action: "RATE_AS_ADMIN" } })) > 0;
  }
  const found = await readSends(store, { ...where, side }, 1);
  return found.length > 0;
}

/**
The stretch that still goes on: no break of more than half an hour and no sending since its last change.
*/
async function openRun(store: Store, author: DraftAuthor, now: Date): Promise<DraftRun | null> {
  const { reviewId, side, authorId } = author;
  const run = await store.draftRun.findFirst({
    where: { reviewId, side, authorId, changedAt: { gte: new Date(now.getTime() - BREAK_MS) } },
    orderBy: { changedAt: "desc" },
  });
  if (run === null) return null;
  return (await isSentSince(store, author, run.changedAt)) ? null : run;
}

/**
Call it under the lock of the review: two windows then add to one row in turn.
*/
export async function noteDraft(
  store: Store,
  author: DraftAuthor,
  skillIds: readonly string[],
): Promise<void> {
  if (skillIds.length === 0) return;
  const { reviewId, side, authorId } = author;
  const changedAt = new Date();
  const run = await openRun(store, author, changedAt);
  const changed = [...new Set([...(run?.skillIds ?? []), ...skillIds])];
  if (run === null) {
    await store.draftRun.create({
      data: { reviewId, side, authorId, skillIds: changed, changedAt },
    });
    return;
  }
  await store.draftRun.update({ where: { id: run.id }, data: { skillIds: changed, changedAt } });
}

export async function draftRunsBy(
  store: Store,
  authorId: string,
  most: number,
): Promise<DraftRun[]> {
  return store.draftRun.findMany({
    where: { authorId },
    orderBy: { changedAt: "desc" },
    take: most,
  });
}
