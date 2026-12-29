import type { Viewer } from "../../../src/logic/review/access.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { refuseIf } from "../refusal.ts";
import { inSnapshot, inTransaction, type Store } from "../store/database.ts";

export const NOT_ADMIN = "Это доступно только администратору";

/**
The journal and the card: the rights, the limits and the events all come from one moment.
*/
export function readAsAdmin<T>(
  client: PrismaClient,
  viewer: Viewer,
  work: (store: Store) => Promise<T>,
): Promise<T> {
  return inSnapshot(client, async (store) => {
    refuseIf(!viewer.isAdmin, NOT_ADMIN);
    return work(store);
  });
}

/**
Refuses before the database is asked anything, so the answer tells nothing.
*/
export function asAdmin<T>(
  client: PrismaClient,
  viewer: Viewer,
  work: (store: Store) => Promise<T>,
): Promise<T> {
  return inTransaction(client, async (store) => {
    refuseIf(!viewer.isAdmin, NOT_ADMIN);
    return work(store);
  });
}
