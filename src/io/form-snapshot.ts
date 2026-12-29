import { createHash } from "node:crypto";

import type { MatrixData } from "../logic/unified-model.ts";

export type FormKind = "self" | "review";

export interface FormKey {
  employeeId: string;
  period: number;
  kind: FormKind;
}

// Hidden sheet of a form: what the form was issued for and what was sent in it.
export const METADATA_SHEET = "_Форма";
export const METADATA_CELLS = {
  employee: "B1",
  period: "B2",
  snapshot: "B3",
  kind: "B4",
};
export const FIRST_NOTE_ROW = 6;

// The role was renamed to the shorter word in O-1046; books and notes issued before the
// renaming still carry the old method text, and every reader of a book takes both texts.
// Only new files write the new one.
const OLD_REVIEW_METHOD = "Оценка техлида";

export const methodName = (kind: FormKind): string =>
  kind === "self" ? "Самооценка" : "Оценка лида";

export const methodNames = (kind: FormKind): readonly string[] =>
  kind === "self" ? [methodName(kind)] : [methodName(kind), OLD_REVIEW_METHOD];

function compareIds([a]: [string, unknown], [b]: [string, unknown]): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

// Fingerprint of the ratings that the form was issued with.
export function assessmentSnapshot(
  data: MatrixData,
  { employeeId, period, kind }: FormKey,
): string {
  const rows = data.assessments
    .filter((row) => row.employeeId === employeeId && row.period === period)
    .map((row): [string, number | null] => [row.skillId, kind === "self" ? row.self : row.lead])
    .toSorted(compareIds);
  return createHash("sha256")
    .update(JSON.stringify([kind, employeeId, period, rows]))
    .digest("hex");
}
