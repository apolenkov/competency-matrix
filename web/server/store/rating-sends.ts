import type { Store } from "./database.ts";
import { blankOver, OWNER } from "./drafts.ts";
import { type Author, FILLED } from "./ratings.ts";
import { writeSending } from "./sends.ts";

interface SendingScope {
  readonly skillIds: Iterable<string>;
  readonly requiredIds: readonly string[];
}

export async function markSent(
  store: Store,
  author: Author,
  { skillIds, requiredIds }: SendingScope,
): Promise<void> {
  const { reviewId, side, authorId } = author;
  const at = new Date();
  const rows = await store.rating.updateManyAndReturn({
    select: { skillId: true },
    where: { reviewId, side, skillId: { in: [...skillIds] }, sentAt: null, ...FILLED },
    // Whoever sends an answer answers for it.
    data: { sentAt: at, authorId },
  });
  await writeSending(store, author, { kind: "SENT", rows, requiredIds, at });
}

export async function markUnsent(
  store: Store,
  author: Author,
  { skillIds, requiredIds }: SendingScope,
): Promise<void> {
  const { reviewId, side, authorId } = author;
  const rows = await store.rating.updateManyAndReturn({
    select: { skillId: true },
    where: { reviewId, side, skillId: { in: [...skillIds] }, sentAt: { not: null } },
    // Recalled: the recaller's draft.
    data: { sentAt: null, authorId },
  });
  await writeSending(store, author, { kind: "RECALLED", rows, requiredIds, at: new Date() });
}

export interface Correction {
  readonly skillId: string;
  readonly from: number | null;
  readonly to: number;
  readonly reason: string;
}

/**
A new mark in place of a sent one, or the first one for a skill without a sent mark. Who wrote the sending stays;
who changed it and why is in the history.
*/
export async function changeSent(
  store: Store,
  { reviewId, side, authorId }: Author,
  { skillId, from, to, reason }: Correction,
): Promise<void> {
  const key = { reviewId_skillId_side: { reviewId, skillId, side } };
  const now = await store.rating.findUnique({ where: key, select: OWNER });
  const mark = { value: to, cannotRate: false };
  const isNew = now?.sentAt == null;
  await store.rating.upsert({
    where: key,
    create: { reviewId, skillId, side, authorId, ...mark, sentAt: new Date() },
    update: isNew ? { ...blankOver(now, authorId), ...mark, authorId, sentAt: new Date() } : mark,
  });
  await store.ratingChange.create({
    data: { reviewId, skillId, side, actorId: authorId, fromValue: from, toValue: to, reason },
  });
}
