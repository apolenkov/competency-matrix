/**
Every look at and change of the catalogue and the reference books: an administrator, one at a time.
*/
import type { Viewer } from "../../../src/logic/review/access.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { lockCatalog } from "../store/catalog-seed.ts";
import type { Store } from "../store/database.ts";
import { lockPeriods } from "../store/periods.ts";
import { asAdmin } from "./work.ts";

export function onCatalog<T>(
  client: PrismaClient,
  viewer: Viewer,
  work: (store: Store) => Promise<T>,
): Promise<T> {
  return asAdmin(client, viewer, async (store) => {
    // Periods before roles, the order of every writer: a renamed role is written to the period.
    await lockPeriods(store);
    await lockCatalog(store);
    return work(store);
  });
}
