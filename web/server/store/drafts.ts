/**
The unsent answers: who meets them, what a write of one changes and what removes them. A draft of the tech lead
belongs to its author: whoever else holds the check neither meets nor counts it, and only a reviewer named by hand
removes the drafts of others. A draft without an author came from a book and belongs to the reviewer until the
check moves on.
*/
import type { Prisma } from "../../generated/client.ts";
import type { Store } from "./database.ts";
import type { Author, NewRating, StoredRating } from "./ratings.ts";

/**
The ratings a reader meets, as a condition of the query: of the drafts of the lead only the reader's own, and
none while nobody holds the check.
*/
export function metBy(readerId: string | null): Prisma.RatingWhereInput {
  const others: Prisma.RatingWhereInput[] = [{ side: { not: "LEAD" } }, { sentAt: { not: null } }];
  const own = readerId === null ? [] : [{ authorId: null }, { authorId: readerId }];
  return { OR: [...others, ...own] };
}

interface Owned {
  readonly side: string;
  readonly sentAt: Date | null;
  readonly authorId: string | null;
}

/**
The same rule for rows already in hand: a draft of the lead that this reader did not write.
*/
export function isForeignDraft(
  { side, sentAt, authorId }: Owned,
  readerId: string | null,
): boolean {
  if (side !== "LEAD" || sentAt !== null) return false;
  const isOfAnother = authorId !== null && authorId !== readerId;
  return readerId === null || isOfAnother;
}

export type Answer = Pick<StoredRating, "value" | "cannotRate" | "note">;

export const ANSWER = {
  value: true,
  cannotRate: true,
  note: true,
} satisfies Prisma.RatingSelect;
export const OWNER = { side: true, sentAt: true, authorId: true } satisfies Prisma.RatingSelect;
const NO_ANSWER: Answer = { value: null, cannotRate: false, note: "" };

export function isSameAnswer(a: Answer, b: Answer): boolean {
  return a.value === b.value && a.cannotRate === b.cannotRate && a.note === b.note;
}

export interface Columns {
  readonly value?: number | null;
  readonly cannotRate?: boolean;
  readonly note?: string;
}

/**
An absent field stays out of the query: the database keeps what it has.
*/
function given({ value, cannotRate, note }: Omit<NewRating, "skillId">): Columns {
  return {
    ...(value !== undefined && { value }),
    ...(cannotRate !== undefined && { cannotRate }),
    ...(note !== undefined && { note }),
  };
}

/**
A rating and "cannot rate" exclude each other: the one that is set clears the other, in any order of changes.
*/
export function consistent(change: Omit<NewRating, "skillId">): Columns {
  const columns = given(change);
  if (typeof columns.value === "number") return { ...columns, cannotRate: false };
  return columns.cannotRate === true ? { ...columns, value: null } : columns;
}

/**
The one question before a write of any side: the line the author sees with the patch on it, or null when the
patch changes nothing there, so nothing goes to the database. Null stands for a line with nothing in it.
*/
export function lineAfter<Line extends Answer>(
  seen: Line | null,
  patch: Columns,
): (Line & Answer) | (Answer & Columns) | null {
  const before = seen ?? NO_ANSWER;
  const next = { ...before, ...patch };
  return isSameAnswer(before, next) ? null : next;
}

/**
What the next writer of a line starts from: nothing of another person's draft goes on.
*/
export function blankOver(before: Owned | null, authorId: string): Columns {
  const isForeign = before !== null && isForeignDraft(before, authorId);
  return isForeign ? NO_ANSWER : {};
}

/**
Writes the draft and tells whether it differs from what the author saw: a repeated save is no work for the journal.
*/
export async function didChangeDraft(
  store: Store,
  { reviewId, side, authorId }: Author,
  { skillId, ...change }: NewRating,
): Promise<boolean> {
  const rating = consistent(change);
  const key = { reviewId_skillId_side: { reviewId, skillId, side } };
  const found = await store.rating.findUnique({ where: key, select: { ...ANSWER, ...OWNER } });
  const blank = blankOver(found, authorId);
  if (lineAfter(found === null ? null : { ...found, ...blank }, rating) === null) return false;
  await store.rating.upsert({
    where: key,
    create: { reviewId, skillId, side, authorId, ...rating },
    update: { authorId, ...blank, ...rating },
  });
  return true;
}

/**
Names the holder of the check as the author of the drafts of a book, before the check moves on.
*/
export async function claimLeadDrafts(
  store: Store,
  reviewId: string,
  holderId: string | null,
): Promise<void> {
  if (holderId === null) return;
  const where = { reviewId, side: "LEAD" as const, sentAt: null, authorId: null };
  await store.rating.updateMany({ where, data: { authorId: holderId } });
}

/**
A reviewer named by hand starts without the drafts of others.
*/
export async function removeLeadDrafts(
  store: Store,
  reviewId: string,
  keptAuthorId: string,
): Promise<void> {
  const OR = [{ authorId: null }, { authorId: { not: keptAuthorId } }];
  await store.rating.deleteMany({ where: { reviewId, side: "LEAD", sentAt: null, OR } });
}
