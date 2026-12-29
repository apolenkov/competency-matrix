import type { Viewer } from "../../../src/logic/review/access.ts";
import { RATINGS, type SelfSheet } from "../../contract/sheet.ts";
import type { SheetEntry, SheetRevision } from "../../contract/sheet-history.ts";
import type { PrismaClient, SelfRevision } from "../../generated/client.ts";
import { inSnapshot } from "../store/database.ts";
import { GAP } from "../store/self-revisions.ts";
import { compareEntries } from "./history-diff.ts";
import { validEntries } from "./revision-shape.ts";
import { selfSheet } from "./sheets.ts";

function historyOf(
  rows: readonly SelfRevision[],
  author: string,
  expected: readonly string[],
): SheetRevision[] {
  return rows.map((row, index) => {
    const prior = rows[index + 1];
    const after = validEntries(row, expected);
    const before = validEntries(prior, expected);
    const changes = after === null || before === null ? null : compareEntries(before, after);
    const kind = row.kind === "start" || row.kind === "restore" ? row.kind : "edit";
    const hasGap = after === null;
    return {
      id: row.id,
      author,
      at: row.at.toISOString(),
      kind,
      changes: changes ?? [],
      ...(hasGap && { problem: GAP }),
    };
  });
}

function overlay(sheet: SelfSheet, current: readonly SheetEntry[] | null): SelfSheet {
  const entries = new Map(current?.map((item) => [item.skillId, item]));
  const skills = sheet.skills.map((skill) => {
    const saved = entries.get(skill.id);
    return saved === undefined
      ? skill
      : { ...skill, value: skillMark(saved.value), note: saved.note };
  });
  return { ...sheet, skills };
}

function skillMark(value: number | null): SelfSheet["skills"][number]["value"] {
  return RATINGS.find((mark) => mark === value) ?? null;
}

/**
One read fixes the version and all its visible answers at the same instant.
*/
export function ownSheetWithHistory(
  client: PrismaClient,
  viewer: Viewer,
): Promise<{
  readonly sheet: SelfSheet;
  readonly revisions: readonly SheetRevision[];
  readonly expected: string;
} | null> {
  return inSnapshot(client, async (store) => {
    const sheet = await selfSheet(store, viewer);
    if (sheet === null) return null;
    const where = { reviewId: sheet.reviewId, ownerId: viewer.personId };
    const rows = await store.selfRevision.findMany({ where, orderBy: { seq: "desc" } });
    const current = rows[0];
    const ids = sheet.skills.map(({ id }) => id);
    return {
      sheet: overlay(sheet, validEntries(current, ids)),
      revisions: historyOf(rows, sheet.personName, ids),
      expected: current?.id ?? "initial",
    };
  });
}
