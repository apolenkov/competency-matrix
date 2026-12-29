import { RATING_MODE } from "../../contract/rating-mode.ts";
import { RATINGS } from "../../contract/sheet.ts";
import type { Prisma } from "../../generated/client.ts";
import type { Store } from "./database.ts";
import {
  ANSWER,
  type Answer,
  type Columns,
  consistent,
  isSameAnswer,
  lineAfter,
} from "./drafts.ts";
import { type Author, FILLED, type NewRating, type Side } from "./ratings.ts";

async function skillsWithoutNote(
  store: Store,
  reviewId: string,
  side: Side | typeof ADMIN_SIDE,
): Promise<string[]> {
  const rows = await store.rating.findMany({
    where: { reviewId, side, cannotRate: true, note: "" },
    select: { skillId: true },
  });
  return rows.map(({ skillId }) => skillId);
}

/**
The ratings the administrator writes in place of the tech lead. None of the queries above
names the ADMIN side, so these rows reach nobody but the administrator's own screens.
*/
const ADMIN_SIDE = "ADMIN";

export interface AdminRating {
  readonly skillId: string;
  readonly value: number | null;
  readonly cannotRate: boolean;
  readonly note: string;
  readonly sentAt: Date | null;
}

interface ByReview {
  readonly reviewId: string;
}

type ByAuthor = Omit<Author, "side">;

export async function readAdminRatings(
  store: Store,
  { reviewId }: ByReview,
): Promise<AdminRating[]> {
  return store.rating.findMany({
    where: { reviewId, side: ADMIN_SIDE },
    select: { skillId: true, value: true, cannotRate: true, note: true, sentAt: true },
  });
}

/**
The newest sending kept behind the drafts of the administrator.
*/
export async function adminSendingBehind(
  store: Store,
  { reviewId }: ByReview,
  sheetIds: ReadonlySet<string>,
): Promise<Date | null> {
  const last = await store.adminUndo.findFirst({
    where: { reviewId, skillId: { in: [...sheetIds] } },
    orderBy: { sentAt: "desc" },
    select: { sentAt: true },
  });
  return last?.sentAt ?? null;
}

/**
Which skills the administrator has answered in place of the tech lead; the values stay here.
*/
export async function adminSentSkills(
  store: Store,
  { reviewId }: ByReview,
): Promise<ReadonlySet<string>> {
  const rows = await store.rating.findMany({
    where: { reviewId, side: ADMIN_SIDE, sentAt: { not: null } },
    select: { skillId: true },
  });
  return new Set(rows.map(({ skillId }) => skillId));
}

/**
Whether an answer of the administrator still waits for sending: until it goes, another mark counts.
*/
export async function hasAdminDrafts(
  store: Store,
  { reviewId }: ByReview,
  sheetIds: ReadonlySet<string>,
): Promise<boolean> {
  const where = {
    reviewId,
    side: ADMIN_SIDE,
    sentAt: null,
    skillId: { in: [...sheetIds] },
    ...FILLED,
  } satisfies Prisma.RatingWhereInput;
  return (await store.rating.count({ where })) > 0;
}

/**
The first line of the administrator about a skill starts from the sent answer of the tech lead that the sheet
shows there: words alone must not wipe the mark they are written about.
*/
async function firstAdminAnswer(
  store: Store,
  { reviewId, skillId }: ByReview & { readonly skillId: string },
): Promise<Answer> {
  const lead = await store.rating.findFirst({
    where: {
      reviewId,
      skillId,
      side: "LEAD",
      sentAt: { not: null },
      review: { person: { ratingMode: RATING_MODE.withLead } },
    },
    select: ANSWER,
  });
  const value = RATINGS.find((mark) => mark === lead?.value) ?? null;
  // The words of the tech lead explain only their own "cannot rate", as on the sheet; those of a mark stay hidden.
  return {
    value,
    cannotRate: lead?.cannotRate ?? false,
    note: lead?.cannotRate === true ? lead.note : "",
  };
}

interface AdminKey extends ByReview {
  readonly skillId: string;
  readonly side: typeof ADMIN_SIDE;
}

/**
ADMIN history keeps the last sending behind a draft, separate from SELF and LEAD corrections.
Only a sent refusal has a null mark. Its note is the reason shown with it.
*/
type SentAnswer = Answer & { readonly sentAt: Date; readonly authorId: string };

async function adminBaseline(store: Store, key: AdminKey): Promise<SentAnswer | null> {
  const { reviewId, skillId } = key;
  const last = await store.adminUndo.findUnique({
    where: { reviewId_skillId: { reviewId, skillId } },
    select: { value: true, note: true, sentAt: true, authorId: true },
  });
  return last === null ? null : { ...last, cannotRate: last.value === null };
}

async function didRestoreAdminAnswer(store: Store, key: AdminKey, next: Answer): Promise<boolean> {
  const sent = await adminBaseline(store, key);
  const original = sent ?? (await firstAdminAnswer(store, key));
  if (!isSameAnswer(next, original)) return false;
  const where = { reviewId_skillId_side: key };
  if (sent === null) await store.rating.delete({ where });
  else {
    await store.rating.update({ where, data: sent });
    await store.adminUndo.deleteMany({ where: { reviewId: key.reviewId, skillId: key.skillId } });
  }
  return true;
}

async function didCreateAdminDraft(
  store: Store,
  target: AdminKey & ByAuthor,
  patch: Columns,
): Promise<boolean> {
  const lead = await firstAdminAnswer(store, target);
  const note = patch.cannotRate === false ? "" : lead.note;
  // A delayed note or an offline queue can deliver the edit and its undo in one write.
  const first = lineAfter(lead, { note, ...patch });
  if (first === null) return false;
  await store.rating.create({ data: { ...target, ...first } });
  return true;
}

async function keepSentAnswer(store: Store, key: AdminKey, sent: SentAnswer): Promise<void> {
  const { reviewId, skillId } = key;
  const { sentAt, authorId, value, note } = sent;
  const data = { sentAt, authorId, value, note };
  await store.adminUndo.upsert({
    where: { reviewId_skillId: { reviewId, skillId } },
    create: { reviewId, skillId, ...data },
    update: data,
  });
}

/**
Undo sends the visible answer back. Restore its sending, or remove the override
when the sheet originally showed the lead's answer. Tells whether the answer the sheet has
shown is another one now.
*/
export async function didChangeAdminDraft(
  store: Store,
  { reviewId, authorId }: ByAuthor,
  { skillId, ...change }: NewRating,
): Promise<boolean> {
  const key: AdminKey = { reviewId, skillId, side: ADMIN_SIDE };
  const where = { reviewId_skillId_side: key };
  const current = await store.rating.findUnique({ where });
  const patch = consistent(change);
  if (current === null) return didCreateAdminDraft(store, { ...key, authorId }, patch);
  const next = lineAfter(current, patch);
  // A repeated save must not undo what is recorded.
  if (next === null) return false;
  if (current.sentAt !== null) {
    const sent = { ...current, sentAt: current.sentAt, authorId: current.authorId ?? authorId };
    await keepSentAnswer(store, key, sent);
  } else if (await didRestoreAdminAnswer(store, key, next)) return true;
  await store.rating.update({ where, data: { ...patch, authorId, sentAt: null } });
  return true;
}

/**
Tells how many answers have gone.
*/
export async function markAdminSent(
  store: Store,
  { reviewId, authorId }: ByAuthor,
  skillIds: readonly string[],
): Promise<number> {
  const sent = await store.rating.updateManyAndReturn({
    select: { skillId: true },
    where: { reviewId, side: ADMIN_SIDE, skillId: { in: [...skillIds] }, sentAt: null, ...FILLED },
    data: { sentAt: new Date(), authorId },
  });
  await store.adminUndo.deleteMany({
    where: { reviewId, skillId: { in: sent.map((row) => row.skillId) } },
  });
  return sent.length;
}

/**
"Cannot rate" without a reason is not an answer yet, and the same holds for the administrator.
*/
export function unexplainedByAdmin(store: Store, { reviewId }: ByReview): Promise<string[]> {
  return skillsWithoutNote(store, reviewId, ADMIN_SIDE);
}

export async function adminSentByReview(
  store: Store,
  ids: string[],
): Promise<Map<string, { readonly skillId: string; readonly cannotRate: boolean }[]>> {
  const rows = await store.rating.findMany({
    where: { reviewId: { in: ids }, side: ADMIN_SIDE, sentAt: { not: null }, ...FILLED },
    select: { reviewId: true, skillId: true, cannotRate: true },
  });
  return Map.groupBy(rows, (row) => row.reviewId);
}
