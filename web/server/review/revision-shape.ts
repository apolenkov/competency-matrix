import type { SheetEntry } from "../../contract/sheet-history.ts";
import type { SelfRevision } from "../../generated/client.ts";
import { entriesOf } from "../store/self-revisions.ts";

/**
Never render or restore a partial revision as a full sheet, even when it is the first one.
*/
export function hasSheetRows(
  expected: readonly string[],
  rows: readonly { readonly skillId: string }[] | null,
): boolean {
  if (rows === null || expected.length === 0 || expected.length !== rows.length) return false;
  const ids = new Set(rows.map(({ skillId }) => skillId));
  const required = new Set(expected);
  if (required.size !== expected.length || ids.size !== rows.length) return false;
  const isValid = expected.every((id) => id.trim() !== "");
  return isValid && ids.isSubsetOf(required);
}

export function validEntries(
  row: SelfRevision | undefined | null,
  expected: readonly string[],
): readonly SheetEntry[] | null {
  if (row === undefined || row === null) return null;
  const entries = entriesOf(row);
  return hasSheetRows(expected, entries) ? entries : null;
}
