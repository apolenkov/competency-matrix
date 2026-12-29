/**
Brings a deleted role, skill or reference value back, within thirty days.
*/
import { z } from "zod";

import type { Viewer } from "../../../src/logic/review/access.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { Refusal, refuseIf } from "../refusal.ts";
import { type BookKind, BOOKS, type Entry } from "../store/books.ts";
import type { Store } from "../store/database.ts";
import { writeDecision } from "../store/journal.ts";
import { liveRoles, restoreRole } from "../store/roles.ts";
import { isSkillNameTaken, isStageGone, setSkillDeleted } from "../store/skills.ts";
import { findTrash, removeTrash, type StoredTrash } from "../store/trash.ts";
import { onCatalog } from "./catalog-work.ts";

const skillHeld = z.strictObject({ schemaVersion: z.literal(1) });

function payload<T>(schema: z.ZodType<T>, data: unknown): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new Refusal("Вернуть это пока нельзя");
  return parsed.data;
}

const TAKEN = "Уже есть другое значение с таким названием";

const held = z.object({
  schemaVersion: z.literal(1),
  book: z.enum(["product", "job", "grade", "level", "stage"]),
  from: z.number().nullable(),
  people: z.array(z.string()),
  others: z.array(z.string()),
  replacementId: z.string().optional(),
});

const roleHeld = z.object({
  schemaVersion: z.literal(1),
  nextId: z.string(),
  named: z.array(z.string()),
  came: z.array(z.string()),
});

/**
What the returned value pointed to may be deleted since: then the link goes, and the administrator names another.
*/
async function dropGoneLinks(store: Store, kind: BookKind, own: Entry): Promise<void> {
  const [grades, levels] = [await BOOKS.grade.rows(store), await BOOKS.level.rows(store)];
  const isGone = (rows: readonly Entry[], id: string | null | undefined): boolean =>
    id != null && rows.every((row) => row.id !== id);
  await BOOKS[kind].write(store, own.id, {
    ...(isGone(grades, own.gradeId) && { gradeId: null }),
    ...(isGone(levels, own.expectedLevelId) && { expectedLevelId: null }),
  });
}

/**
A value added since may have taken the place of the returned one: two on one place could never be moved apart.
*/
async function settle(store: Store, kind: BookKind, id: string): Promise<void> {
  const rows = await BOOKS[kind].rows(store);
  const own = rows.find((row) => row.id === id);
  if (own === undefined) return;
  await dropGoneLinks(store, kind, own);
  const others = rows.filter((row) => row.id !== id).map(({ position = 0 }) => position);
  if (others.includes(own.position ?? 0)) {
    await BOOKS[kind].place(store, id, Math.max(...others) + 1);
  }
}

async function restoreValue(store: Store, { refId, name, data }: StoredTrash): Promise<void> {
  const { book: kind, from, people, others, replacementId } = payload(held, data);
  const book = BOOKS[kind];
  const rows = await book.rows(store);
  refuseIf(
    rows.some((row) => row.name === name),
    TAKEN,
  );
  refuseIf(
    from !== null && rows.some((row) => row.fromPoints === from),
    "Порог этого уровня уже занят",
  );
  // A later choice stays: only those who still hold the replacement come back.
  const replacement = rows.find((row) => row.id === replacementId);
  const now =
    replacement === undefined ? { people: [], others: [] } : await book.holders(store, replacement);
  const stayed = {
    people: people.filter((id) => now.people.includes(id)),
    others: others.filter((id) => now.others.includes(id)),
  };
  await book.setDeleted(store, refId, null);
  await settle(store, kind, refId);
  await book.assign(store, stayed, { id: refId, name });
}

async function bringBack(store: Store, entry: StoredTrash): Promise<void> {
  const { kind, refId, name, data } = entry;
  if (kind === "role") {
    const roles = await liveRoles(store);
    refuseIf(
      roles.some((role) => role.name === name),
      TAKEN,
    );
    await restoreRole(store, { id: refId, name }, payload(roleHeld, data));
  } else if (kind === "skill") {
    payload(skillHeld, data);
    refuseIf(await isSkillNameTaken(store, name, refId), TAKEN);
    refuseIf(await isStageGone(store, refId), "Этап этого навыка удалён: сначала верните этап");
    await setSkillDeleted(store, refId, null);
  } else {
    // Teams and people come back through their own screens, not written yet.
    refuseIf(kind !== "dictionary", "Вернуть это пока нельзя");
    await restoreValue(store, entry);
  }
}

export function restoreEntry(client: PrismaClient, viewer: Viewer, trashId: string): Promise<void> {
  return onCatalog(client, viewer, async (store) => {
    const entry = await findTrash(store, trashId);
    refuseIf(entry === null, "Этого уже нет в удалённых");
    if (entry === null) return;
    await bringBack(store, entry);
    await removeTrash(store, entry.id);
    const { name: subject } = entry;
    const actorId = viewer.personId;
    await writeDecision(store, { actorId, action: "RESTORE_ENTRY", subject: `«${subject}»` });
  });
}
