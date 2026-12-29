/**
What was deleted: kept for thirty days with what it takes to bring it back.
*/
import type { TrashKind } from "../../contract/people.ts";
import type { Prisma } from "../../generated/client.ts";
import type { Store } from "./database.ts";

const DAY_MS = 86_400_000;
const KEPT_DAYS = 30;

export interface NewTrash {
  readonly kind: TrashKind;
  readonly refId: string;
  readonly name: string;
  readonly data: Prisma.InputJsonObject;
  readonly actorId: string;
}

function keptSince(): Date {
  return new Date(Date.now() - KEPT_DAYS * DAY_MS);
}

export async function addTrash(store: Store, entry: NewTrash): Promise<void> {
  await store.trash.create({ data: { ...entry, data: { ...entry.data, schemaVersion: 1 } } });
}

export type StoredTrash = Prisma.TrashGetPayload<object>;

/**
The newest first; an entry older than thirty days is gone for the screens.
*/
export async function keptTrash(store: Store): Promise<StoredTrash[]> {
  const where = { deletedAt: { gt: keptSince() } };
  return store.trash.findMany({ where, orderBy: { deletedAt: "desc" } });
}

export async function findTrash(store: Store, id: string): Promise<StoredTrash | null> {
  return store.trash.findFirst({ where: { id, deletedAt: { gt: keptSince() } } });
}

export async function removeTrash(store: Store, id: string): Promise<void> {
  await store.trash.delete({ where: { id } });
}
