import type { EntryDelta, SheetEntry } from "../../contract/sheet-history.ts";

/**
Indexes entries by skill id in O(n).
Returns null when the list is not a complete state: an empty id or a
duplicated id breaks the one-entry-per-skill invariant.
*/
function indexById(entries: readonly SheetEntry[]): Map<string, SheetEntry> | null {
  const byId = new Map<string, SheetEntry>();
  for (const entry of entries) {
    if (entry.skillId.trim() === "" || byId.has(entry.skillId)) {
      return null;
    }
    byId.set(entry.skillId, entry);
  }
  return byId;
}

/**
Returns the delta for one matched pair of rows, or null when neither
`value` nor `note` actually changed. `value` uses strict comparison, so 0
and null are different; `note` is compared as-is, preserving whitespace.
A name-only change is not a change, and the reported name comes from
`after`. Neither input is mutated.
*/
function deltaOfPair(before: SheetEntry, after: SheetEntry): EntryDelta | null {
  return before.value === after.value && before.note === after.note
    ? null
    : { skillId: after.skillId, name: after.name, before, after };
}

function collectDeltas(
  after: readonly SheetEntry[],
  beforeById: ReadonlyMap<string, SheetEntry>,
): EntryDelta[] | null {
  const deltas: EntryDelta[] = [];
  for (const afterEntry of after) {
    const beforeEntry = beforeById.get(afterEntry.skillId);
    if (beforeEntry === undefined) return null;
    const change = deltaOfPair(beforeEntry, afterEntry);
    if (change !== null) deltas.push(change);
  }
  return deltas;
}

/**
Compares two complete sheet versions and returns one delta per entry whose
`value` or `note` actually changed, in `after` order.

Returns null when either side is not a complete state (empty or duplicated
id) or when the two id sets differ. Inputs are never mutated; two empty
arrays give an empty result.
*/
export function compareEntries(
  before: readonly SheetEntry[],
  after: readonly SheetEntry[],
): readonly EntryDelta[] | null {
  const beforeById = indexById(before);
  const afterById = indexById(after);
  return beforeById === null || afterById?.size !== beforeById.size
    ? null
    : collectDeltas(after, beforeById);
}
