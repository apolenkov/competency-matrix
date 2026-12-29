import type { Viewer } from "../../../src/logic/review/access.ts";
import type { Dictionaries, DictionaryRow } from "../../contract/dictionaries.ts";
import type { PrismaClient } from "../../generated/client.ts";
import {
  type BookKind,
  BOOKS,
  type Entry,
  heldUses,
  LIVING,
  scaleSteps,
  seenUses,
} from "../store/books.ts";
import type { Store } from "../store/database.ts";
import { onCatalog } from "./catalog-work.ts";

const PLAIN = { gradeId: null, expectedLevelId: null, from: null, about: "" };

function rowOf(entry: Entry, uses: number, holders: number): DictionaryRow {
  const { id, name, gradeId = null, expectedLevelId = null, fromPoints, about = "" } = entry;
  return {
    id,
    name,
    uses,
    holders,
    gradeId,
    expectedLevelId,
    from: fromPoints ?? null,
    about,
  };
}

async function rowsOf(store: Store, viewerId: string, kind: BookKind): Promise<DictionaryRow[]> {
  const rows: DictionaryRow[] = [];
  const entries = await BOOKS[kind].rows(store);
  for (const entry of entries) {
    const held = await BOOKS[kind].holders(store, entry, LIVING);
    rows.push(rowOf(entry, seenUses(kind, held, viewerId), heldUses(kind, held, viewerId)));
  }
  return rows;
}

async function scaleRows(store: Store): Promise<DictionaryRow[]> {
  const rows: DictionaryRow[] = [];
  const steps = await scaleSteps(store);
  // No count of the marks: its changes would show what others are rating right now.
  for (const { value, name } of steps)
    rows.push({ id: String(value), name, uses: 0, holders: 0, ...PLAIN });
  return rows;
}

export function dictionaries(client: PrismaClient, viewer: Viewer): Promise<Dictionaries> {
  return onCatalog(client, viewer, async (store) => ({
    product: await rowsOf(store, viewer.personId, "product"),
    job: await rowsOf(store, viewer.personId, "job"),
    grade: await rowsOf(store, viewer.personId, "grade"),
    level: await rowsOf(store, viewer.personId, "level"),
    stage: await rowsOf(store, viewer.personId, "stage"),
    scale: await scaleRows(store),
  }));
}
