// Columns that both the builder and the readers of a book rely on.
export const DETAIL = {
  period: 1,
  employee: 2,
  fullName: 3,
  skill: 4,
  block: 5,
  skillName: 6,
  self: 7,
  lead: 8,
  total: 9,
  method: 10,
  note: 11,
  source: 12,
  control: 13,
};

// Level thresholds on the rules sheet.
const FIRST_LEVEL_ROW = 6;
const LEVELS = 4;
export const THRESHOLDS = {
  levelColumn: 5,
  shareColumn: 6,
  rows: Array.from({ length: LEVELS }, (_, index) => FIRST_LEVEL_ROW + index),
};
