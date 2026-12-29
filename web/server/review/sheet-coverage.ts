import { RATINGS } from "../../contract/sheet.ts";
import type { SheetEntry } from "../../contract/sheet-history.ts";

const marks = new Set<number | null>(RATINGS);

/**
Duplicate ids make the answers ambiguous, so the sheet can never be complete.
*/
function hasDuplicateIds(ids: readonly string[]): boolean {
  return new Set(ids).size !== ids.length;
}

/**
A usable entry has a non-blank id and either no value or a known mark.
*/
function isUsable(entry: SheetEntry): boolean {
  return entry.skillId.trim() !== "" && (entry.value === null || marks.has(entry.value));
}

/**
The required list must be non-empty and free of duplicates, and every entry
must be usable and carry a unique skill id.
*/
function isWellFormed(required: readonly string[], entries: readonly SheetEntry[]): boolean {
  return (
    !hasDuplicateIds(entries.map(({ skillId }) => skillId)) &&
    required.length > 0 &&
    !hasDuplicateIds(required) &&
    entries.every((row) => isUsable(row))
  );
}

/**
Optional skills do not hold back the answers for the role. Zero is a full answer.
*/
export function isCompleteSheet(
  required: readonly string[],
  entries: readonly SheetEntry[],
): boolean {
  if (!isWellFormed(required, entries)) {
    return false;
  }
  const byId = new Map(entries.map(({ skillId, value }) => [skillId, value]));
  return required.every((id) => marks.has(byId.get(id) ?? null));
}
