import type ExcelJS from "exceljs";

import { required } from "../../logic/required.ts";
import { hasRoleWeights, type MatrixData } from "../../logic/unified-model.ts";
import { ROLES } from "../catalog-files.ts";
import { FIRST_DATA_ROW, tableRows } from "./sheet-rows.ts";
import { freeze, GREEN, highlight, RED, resultColors, table, title, YELLOW } from "./style.ts";
import { summaryRow, type SummarySlot } from "./summary-row.ts";

const COLUMNS = [
  { name: "Период", width: 10 },
  { name: "ID сотрудника", width: 27 },
  { name: "ФИО", width: 33 },
  { name: "Роль оценки", width: 26 },
  { name: "Основная роль", width: 23 },
  { name: "Присвоенный уровень", width: 16 },
  { name: "Баллы самооценки", width: 16 },
  { name: "Баллы лида", width: 14 },
  { name: "Итоговые баллы", width: 14 },
  { name: "Максимум", width: 10 },
  { name: "% от максимума", width: 14 },
  { name: "Покрытие по весу", width: 14 },
  { name: "Покрытие лида", width: 14 },
  { name: "Уровень по матрице", width: 22 },
  { name: "Статус", width: 32 },
  { name: "Разница уровней", width: 14 },
];
const ROW_HEIGHT = 64;
const columnOf = (name: string) => COLUMNS.findIndex((column) => column.name === name) + 1;
const POINT_COLUMNS = ["Баллы самооценки", "Баллы лида", "Итоговые баллы"].map((name) =>
  columnOf(name),
);
const SHARE_COLUMNS = ["% от максимума", "Покрытие по весу", "Покрытие лида"].map((name) =>
  columnOf(name),
);
const FROZEN_COLUMNS = 3;
const ZOOM = 90;

// A role without weights in the book is not counted: its row in the summary would divide by zero.
function weightedRoles(data: MatrixData): readonly number[] {
  return ROLES.map((_, role) => role).filter((role) => hasRoleWeights(data.skills, role));
}

function slots(data: MatrixData, periods: readonly number[]): SummarySlot[] {
  const roles = weightedRoles(data);
  return periods.flatMap((period) =>
    data.employees.flatMap((employee) =>
      roles.map((roleIndex) => ({ period, employee, role: required(ROLES[roleIndex]), roleIndex })),
    ),
  );
}

function styleRows(summary: ExcelJS.Worksheet): void {
  for (const row of tableRows(summary)) {
    Object.assign(summary.getRow(row), { height: ROW_HEIGHT });
    for (const column of POINT_COLUMNS)
      Object.assign(summary.getCell(row, column), { numFmt: "0.0" });
    for (const column of SHARE_COLUMNS)
      Object.assign(summary.getCell(row, column), { numFmt: "0.0%" });
  }
}

interface Highlight {
  column: string;
  rules: { priority: number; condition: string; color: string }[];
}

const HIGHLIGHTS: Highlight[] = [
  {
    column: "O",
    rules: [
      {
        priority: 4,
        condition: 'ISNUMBER(SEARCH("Навыков без ревью:",O5))',
        color: YELLOW,
      },
    ],
  },
  {
    column: "P",
    rules: [
      { priority: 5, condition: "AND(ISNUMBER(P5),P5<>0)", color: RED },
      { priority: 6, condition: "AND(ISNUMBER(P5),P5=0)", color: GREEN },
    ],
  },
];

function highlights(summary: ExcelJS.Worksheet): void {
  for (const { column, rules } of HIGHLIGHTS)
    summary.addConditionalFormatting({
      ref: `${column}${FIRST_DATA_ROW}:${column}${summary.rowCount}`,
      rules: rules.map(({ priority, condition, color }) => ({
        type: "expression" as const,
        priority,
        formulae: [condition],
        style: highlight(color),
      })),
    });
}

export function fillSummary(summary: ExcelJS.Worksheet, data: MatrixData, periods: number[]): void {
  const rows = slots(data, periods).map((slot, index) =>
    summaryRow(data, slot, index + FIRST_DATA_ROW),
  );
  title(summary, {
    text: "Результаты по ролям",
    help: "Статус жёлтым объясняет навыки и баллы без ревью. Покрытие — доля веса роли, не числа навыков. Красный — уровни отличаются, зелёный — совпадают.",
    columns: COLUMNS.length,
  });
  table(summary, { name: "RoleSummary", columns: COLUMNS, rows });
  Object.assign(summary.getColumn(2), { hidden: true });
  freeze(summary, FROZEN_COLUMNS, ZOOM);
  styleRows(summary);
  resultColors(summary, `N${FIRST_DATA_ROW}:N${summary.rowCount}`, "N5");
  highlights(summary);
}
