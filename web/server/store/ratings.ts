import type { Readable } from "../../../src/logic/review/access.ts";
import type { FilledSkill } from "../../../src/logic/review/stage.ts";
import { RATINGS } from "../../contract/sheet.ts";
import type { Prisma } from "../../generated/client.ts";
import type { Selection, Store } from "./database.ts";
import { ANSWER, isForeignDraft, metBy } from "./drafts.ts";

export type Side = FilledSkill["side"];

export interface StoredRating {
  readonly skillId: string;
  readonly side: Side;
  readonly value: number | null;
  readonly cannotRate: boolean;
  readonly note: string;
  readonly sentAt: Date | null;
}

/**
Only the fields that change.
*/
export interface NewRating {
  readonly skillId: string;
  readonly value?: number | null | undefined;
  readonly cannotRate?: boolean | undefined;
  readonly note?: string | undefined;
}

export interface Author {
  readonly reviewId: string;
  readonly side: Side;
  readonly authorId: string;
}

/**
The sides of a review; the rating of the administrator is read by none of the queries below.
*/
const SIDES: Side[] = ["SELF", "LEAD"];

function isOfReview<T extends { readonly side: string }>(row: T): row is T & { side: Side } {
  const sides: readonly string[] = SIDES;
  return sides.includes(row.side);
}

export const FILLED = {
  OR: [{ value: { not: null } }, { cannotRate: true }],
} satisfies Prisma.RatingWhereInput;

/**
Which skills are filled and sent; the values stay in the database.
*/
export async function filledByReview(
  store: Store,
  ids: string[],
): Promise<Map<string, FilledSkill[]>> {
  const rows = await store.rating.findMany({
    where: { reviewId: { in: ids }, side: { in: SIDES }, ...FILLED },
    select: {
      reviewId: true,
      skillId: true,
      side: true,
      cannotRate: true,
      sentAt: true,
      authorId: true,
      review: { select: { reviewerId: true } },
    },
  });
  const filled = rows
    .filter((row) => isOfReview(row))
    .filter((row) => !isForeignDraft(row, row.review.reviewerId))
    .map(({ reviewId, skillId, side, cannotRate, authorId, sentAt }) => ({
      reviewId,
      skillId,
      side,
      cannotRate,
      authorId,
      isSent: sentAt !== null,
    }));
  return Map.groupBy(filled, (row) => row.reviewId);
}

function sideCondition(side: Side, skills: Readable["self"]): Prisma.RatingWhereInput[] {
  if (skills === "all") return [{ side }];
  return skills.size === 0 ? [] : [{ side, skillId: { in: [...skills] } }];
}

/**
The hidden part never leaves the database: the permission is the condition of the query.
*/
export async function readRatings(
  store: Store,
  reviewId: string,
  readable: Readable & { readonly readerId?: string },
): Promise<StoredRating[]> {
  const allowed = [
    ...sideCondition("SELF", readable.self),
    ...sideCondition("LEAD", readable.lead),
  ];
  if (allowed.length === 0) return [];
  const rows = await store.rating.findMany({
    where: {
      reviewId,
      OR: allowed,
      AND: metBy(readable.readerId ?? (await holderOf(store, reviewId))),
    },
    select: { ...ANSWER, skillId: true, side: true, sentAt: true },
  });
  return rows.filter((row) => isOfReview(row));
}

/**
Without a named reader the drafts of the lead are those of whoever holds the check.
*/
async function holderOf(store: Store, reviewId: string): Promise<string | null> {
  const review = await store.review.findUnique({
    where: { id: reviewId },
    select: { reviewerId: true },
  });
  return review?.reviewerId ?? null;
}

/**
When the employee last changed anything in their own rating.
*/
export async function lastOwnChange(store: Store, reviewId: string): Promise<Date | null> {
  const { _max } = await store.rating.aggregate({
    where: { reviewId, side: "SELF" },
    _max: { updatedAt: true },
  });
  return _max.updatedAt;
}

/**
What the viewer of the journal must not learn: their own tech lead at work, and the self-rating of a person
they check and have not finished with.
*/
export interface Unseen {
  readonly viewerId: string;
  readonly heldBack: readonly string[];
}

export interface StoredCorrection {
  readonly id: string;
  readonly reviewId: string;
  readonly skillId: string;
  readonly actorId: string;
  readonly at: Date;
}

function seenCorrections({ viewerId, heldBack }: Unseen): Prisma.RatingChangeWhereInput {
  return {
    side: { in: SIDES },
    NOT: [{ review: { personId: viewerId } }, { reviewId: { in: [...heldBack] } }],
  };
}

/**
Who has corrected whom, each once.
*/
export async function correctionKinds(
  store: Store,
  unseen: Unseen,
): Promise<Pick<StoredCorrection, "reviewId" | "actorId">[]> {
  const kinds = await store.ratingChange.groupBy({
    by: ["reviewId", "actorId"],
    where: seenCorrections(unseen),
  });
  return kinds;
}

export function latestCorrections(
  store: Store,
  unseen: Unseen,
  { chosen, most }: Selection<Prisma.RatingChangeWhereInput>,
): Promise<StoredCorrection[]> {
  return readCorrections(store, { AND: [seenCorrections(unseen), chosen] }, most);
}

/**
The latest corrections: the marks and the reasons stay in the database.
*/
export async function readCorrections(
  store: Store,
  where: Prisma.RatingChangeWhereInput,
  most: number,
): Promise<StoredCorrection[]> {
  return store.ratingChange.findMany({
    where,
    orderBy: { at: "desc" },
    take: most,
    select: { id: true, reviewId: true, skillId: true, actorId: true, at: true },
  });
}

export async function changesOf(
  store: Store,
  reviewId: string,
): Promise<Prisma.RatingChangeGetPayload<{ include: { actor: true } }>[]> {
  return store.ratingChange.findMany({
    where: { reviewId, side: { in: SIDES } },
    orderBy: [{ at: "asc" }, { id: "asc" }],
    include: { actor: true },
  });
}

const PREVIOUS_SELF = {
  side: "SELF",
  sentAt: { not: null },
  value: { in: [...RATINGS] },
} satisfies Prisma.RatingWhereInput;

export async function hasOwnRatings(
  store: Store,
  reviewId: string,
  sheetIds: ReadonlySet<string>,
): Promise<boolean> {
  const found = await store.rating.findFirst({
    where: { reviewId, ...PREVIOUS_SELF, skillId: { in: [...sheetIds] } },
    select: { skillId: true },
  });
  return found !== null;
}

/**
When the tech lead last sent an answer; null while they have sent nothing.
*/
export async function lastLeadSent(store: Store, reviewId: string): Promise<Date | null> {
  const { _max } = await store.rating.aggregate({
    where: { reviewId, side: "LEAD", sentAt: { not: null } },
    _max: { sentAt: true },
  });
  return _max.sentAt;
}

export type SentValue = Pick<
  Prisma.RatingGetPayload<object>,
  "side" | "skillId" | "value" | "sentAt" | "cannotRate"
>;
// Only sent values for reviews whose scores the caller may see. No notes or drafts.
export async function sentForList(store: Store, ids: string[]): Promise<Map<string, SentValue[]>> {
  const rows = await store.rating.findMany({
    where: { reviewId: { in: ids }, sentAt: { not: null }, side: { in: [...SIDES, "ADMIN"] } },
    select: {
      reviewId: true,
      side: true,
      skillId: true,
      value: true,
      sentAt: true,
      cannotRate: true,
    },
  });
  return Map.groupBy(rows, (row) => row.reviewId);
}
