/**
Every sending and every recall, one row for each. The rows hold no marks, yet the fact of a sending is a secret
too: a caller names the sides that the reader may hear of.
*/
import type { Prisma, Sending, SendingKind } from "../../generated/client.ts";
import type { Selection, Store } from "./database.ts";
import type { Author, Unseen } from "./ratings.ts";

/**
A sending with nothing in it is no sending.
*/
export async function writeSending(
  store: Store,
  { reviewId, side, authorId }: Author,
  {
    kind,
    at,
    rows,
    requiredIds,
  }: {
    readonly kind: SendingKind;
    readonly at: Date;
    readonly rows: readonly { readonly skillId: string }[];
    readonly requiredIds: readonly string[];
  },
): Promise<void> {
  if (rows.length === 0) return;
  // Keep optional-only sends in the journal without increasing the role count.
  const skills = new Set(rows.map((row) => row.skillId)).intersection(new Set(requiredIds)).size;
  await store.sending.create({ data: { reviewId, side, authorId, kind, at, skills } });
}

/**
The newest first.
*/
export async function readSends(
  store: Store,
  where: Prisma.SendingWhereInput,
  most?: number,
): Promise<Sending[]> {
  return store.sending.findMany({
    where,
    orderBy: [{ at: "desc" }, { id: "desc" }],
    ...(most !== undefined && { take: most }),
  });
}

function seenSends({ viewerId, heldBack }: Unseen): Prisma.SendingWhereInput {
  const unseen = [
    { side: "LEAD" as const, review: { personId: viewerId } },
    { side: "SELF" as const, reviewId: { in: [...heldBack] } },
  ];
  return { NOT: unseen };
}

export type SendingKinds = Pick<Sending, "reviewId" | "side" | "authorId" | "kind">;

/**
Who has sent what about whom, each once.
*/
export async function sendKinds(store: Store, unseen: Unseen): Promise<SendingKinds[]> {
  const by = ["reviewId", "side", "authorId", "kind"] as const;
  const kinds = await store.sending.groupBy({ by: [...by], where: seenSends(unseen) });
  return kinds;
}

/**
The chosen sends of the common journal without those its reader must not learn of.
*/
export function latestSends(
  store: Store,
  unseen: Unseen,
  { chosen, most }: Selection<Prisma.SendingWhereInput>,
): Promise<Sending[]> {
  return readSends(store, { AND: [seenSends(unseen), chosen] }, most);
}

/**
What this very author has sent of one side: a new tech lead does not get the sends of the former one.
*/
export function sendsBy(store: Store, author: Author): Promise<Sending[]> {
  const { reviewId, side, authorId } = author;
  return readSends(store, { reviewId, side, authorId, kind: "SENT" });
}
