/**
The journal: who looked at ratings and what an administrator decided. It holds no ratings.
*/
import type { AuditAction, Prisma } from "../../generated/client.ts";
import type { Selection, Store } from "./database.ts";
import { lockPerson } from "./people.ts";

const HOUR_MS = 3_600_000;

/**
The word a changed role stands under in the subject of CHANGE_PERSON: by it the line is kept from the person.
*/
export const ROLE_PART = "роль";
export const MODE_PART = "оценка";

/**
The words of CHANGE_CATALOG about a rewritten explanation of a skill.
*/
export const ABOUT_CHANGED = "описание изменено";

/**
One changed field in the subject of CHANGE_PERSON; null when it says the same as before.
*/
export function changedPart(label: string, from: string | null, to: string | null): string | null {
  return (from ?? "") === (to ?? "") ? null : `${label} «${from ?? "—"}» → «${to ?? "—"}»`;
}

export interface Decision {
  readonly actorId: string;
  readonly action: AuditAction;
  readonly reviewId?: string;
  readonly targetId?: string;
  readonly fromReviewerId?: string | null;
  readonly toReviewerId?: string | null;
  readonly subject?: string;
  readonly at?: Date;
}

export async function writeDecision(store: Store, decision: Decision): Promise<void> {
  await store.auditEvent.create({ data: decision });
}

/**
Kept for as long as the review: whoever was shown the self-rating does not become its tech lead.
*/
export async function noteSelfReads(
  store: Store,
  readerId: string,
  reviewIds: readonly string[],
): Promise<void> {
  const data = reviewIds.map((reviewId) => ({ reviewId, readerId }));
  await store.selfRead.createMany({ data, skipDuplicates: true });
}

export async function hasReadSelf(
  store: Store,
  reviewId: string,
  readerId: string,
): Promise<boolean> {
  return (await store.selfRead.count({ where: { reviewId, readerId } })) > 0;
}

/**
One entry an hour for a person, or for the whole list when no review is given. The caller reads the ratings
in the same transaction: without the entry nothing is shown.
*/
export async function writeView(
  store: Store,
  actorId: string,
  review?: { readonly id: string; readonly personId: string },
): Promise<void> {
  if (review !== undefined) await noteSelfReads(store, actorId, [review.id]);
  // An hour never gets two entries.
  await lockPerson(store, actorId);
  const action = "VIEW_RATINGS";
  const recent = await store.auditEvent.findFirst({
    where: {
      actorId,
      action,
      reviewId: review?.id ?? null,
      at: { gt: new Date(Date.now() - HOUR_MS) },
    },
    select: { id: true },
  });
  if (recent !== null) return;
  const subject = review === undefined ? {} : { reviewId: review.id, targetId: review.personId };
  await writeDecision(store, { actorId, action, ...subject });
}

export interface StoredEvent {
  readonly id: string;
  readonly actorId: string;
  readonly action: AuditAction;
  readonly targetId: string | null;
  readonly fromReviewerId: string | null;
  readonly toReviewerId: string | null;
  readonly subject: string | null;
  readonly at: Date;
}

/**
The looks a reader must not learn of: at their own rating and at a person they are blind about. A look at the
whole list has no subject, and its time alone tells that a score has appeared.
*/
export interface HiddenViews {
  readonly viewerId: string;
  readonly heldBack: readonly string[];
  /**
  Every review the reader checks, finished with or not.
  */
  readonly checked: readonly string[];
  readonly hidesLists: boolean;
  /**
  The people the reader checks and has not answered about yet: their personal skills stay unseen.
  */
  readonly heldBackPeople: readonly string[];
}

function seenViews({ viewerId, heldBack, hidesLists }: HiddenViews): Prisma.AuditEventWhereInput {
  const list = { reviewId: null, ...(hidesLists && { actorId: viewerId }) };
  const person = {
    reviewId: { not: null, notIn: [...heldBack] },
    targetId: { not: viewerId },
  };
  return { OR: [{ action: { not: "VIEW_RATINGS" } }, list, person] };
}

/**
Nobody learns their own role or how they are rated, and that includes the lines in which another administrator changed it. A line
without words names no role, and an empty subject would turn the whole condition into "unknown".
*/
function ownSecrets(viewerId: string): Prisma.AuditEventWhereInput {
  return {
    targetId: viewerId,
    OR: [
      { action: { in: ["RATE_AS_ADMIN", "CHANGE_ROLE"] } },
      { action: "CHANGE_PERSON", subject: { not: null, contains: `${ROLE_PART} «` } },
      { action: "CHANGE_PERSON", subject: { not: null, contains: `${MODE_PART} «` } },
    ],
  };
}

/**
A tech lead with admin rights never hears that another administrator has rated a person they check, whatever
they have answered themselves.
*/
function ratedByOthers({ viewerId, checked }: HiddenViews): Prisma.AuditEventWhereInput {
  return {
    action: "RATE_AS_ADMIN",
    actorId: { not: viewerId },
    reviewId: { not: null, in: [...checked] },
  };
}

/**
The target is compared only where there is one: a line without it would turn the condition into "unknown".
*/
function heldBackSkills({ heldBackPeople }: HiddenViews): Prisma.AuditEventWhereInput {
  const people = { in: [...heldBackPeople] };
  return {
    action: "CHANGE_PERSONAL_SKILL",
    OR: [{ actorId: people }, { AND: [{ targetId: { not: null } }, { targetId: people }] }],
  };
}

/**
What a reader with these limits may see: no sign-ins, which would push everything else out, and nothing of what
an administrator has rated about the reader or of the role they were given.
*/
function visibleEvents(hidden: HiddenViews): Prisma.AuditEventWhereInput {
  return {
    action: { not: "SIGN_IN" },
    NOT: [ownSecrets(hidden.viewerId), ratedByOthers(hidden), heldBackSkills(hidden)],
    ...seenViews(hidden),
  };
}

/**
The latest of the chosen entries the reader may see.
*/
export async function latestEvents(
  store: Store,
  hidden: HiddenViews,
  { chosen, most }: Selection<Prisma.AuditEventWhereInput>,
): Promise<StoredEvent[]> {
  return store.auditEvent.findMany({
    where: { AND: [visibleEvents(hidden), chosen] },
    orderBy: { at: "desc" },
    take: most,
    omit: { reviewId: true },
  });
}

export type EventKind = Pick<
  StoredEvent,
  "action" | "actorId" | "targetId" | "fromReviewerId" | "toReviewerId"
>;

/**
Every kind of entry the reader may see, each once, however long the journal is.
*/
export async function eventKinds(store: Store, hidden: HiddenViews): Promise<EventKind[]> {
  const kinds = await store.auditEvent.groupBy({
    by: ["action", "actorId", "targetId", "fromReviewerId", "toReviewerId"],
    where: visibleEvents(hidden),
  });
  return kinds;
}
