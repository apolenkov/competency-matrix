import { z } from "zod";

import { RATINGS } from "../../contract/sheet.ts";
import type { SheetEntry, SheetRevision } from "../../contract/sheet-history.ts";
import type { SelfRevision } from "../../generated/client.ts";
import type { Store } from "./database.ts";

const entry = z.object({
  skillId: z.string().min(1),
  name: z.string(),
  value: z.literal(RATINGS).nullable(),
  note: z.string(),
});
const stored = z.array(entry).min(1);
export const GAP = "В этой версии есть пропуски. Вернуть её нельзя.";

export interface SheetKey {
  readonly reviewId: string;
  readonly ownerId: string;
}

export function entriesOf(row: SelfRevision): readonly SheetEntry[] | null {
  const parsed = stored.safeParse(row.entries);
  return parsed.success ? parsed.data : null;
}

export function latestRevision(store: Store, key: SheetKey): Promise<SelfRevision | null> {
  return store.selfRevision.findFirst({ where: key, orderBy: { seq: "desc" } });
}

interface Version extends SheetKey {
  readonly entries: readonly SheetEntry[];
  readonly kind: SheetRevision["kind"];
  readonly requestId?: string;
  readonly sourceId?: string;
  readonly sourceReviewId?: string;
  readonly requestData?: string;
}

export function recordRevision(store: Store, version: Version): Promise<SelfRevision> {
  const entries = version.entries.map((item) => ({ ...item }));
  return store.selfRevision.create({ data: { ...version, entries, at: new Date() } });
}
