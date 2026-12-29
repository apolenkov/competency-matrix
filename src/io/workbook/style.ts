import type ExcelJS from "exceljs";

import { required } from "../../logic/required.ts";
import { LEVEL_NAMES, type MatrixData, skillOrigin } from "../../logic/unified-model.ts";
import { FIRST_DATA_ROW, HEADER_ROW } from "./sheet-rows.ts";

export const RED = "FFF4B4AE";
export const GREEN = "FF9ED5B2";
export const COLORS = [RED, "FFFFD8A8", "FFD7E9B5", GREEN];
export const YELLOW = "FFFFE8A3";
export const NAVY = "FF17324D";
export const GREY = "FFF0F2F5";
const WHITE = "FFFFFFFF";
const SLATE = "FF526579";

const FONT = "Aptos";
const TEXT_SIZE = 11;
const TITLE_SIZE = 19;
const TITLE_HEIGHT = 34;
const HEADER_HEIGHT = 58;
const ROW_HEIGHT = 34;
const TABLE_ZOOM = 85;
const ALPHABET_LENGTH = 26;
const CODE_OF_A = 65;
const MID_RATING = 1.5;
const TOP_RATING = 3;
const WRAPPED_LINE_HEIGHT = 16;

export const quote = (value: string): string => `"${value.replaceAll('"', '""')}"`;

export const formula = (
  expression: string,
  result: NonNullable<ExcelJS.CellFormulaValue["result"]>,
): ExcelJS.CellFormulaValue => ({ formula: expression, result });

// Spreadsheet name of a column: 1 is A, 27 is AA.
export function letter(column: number): string {
  if (column <= 0) return "";
  const last = String.fromCodePoint(CODE_OF_A + ((column - 1) % ALPHABET_LENGTH));
  return letter(Math.floor((column - 1) / ALPHABET_LENGTH)) + last;
}

export const solidFill = (argb: string): ExcelJS.FillPattern => ({
  type: "pattern",
  pattern: "solid",
  fgColor: { argb },
});

// Fill of a conditional format, which Excel takes from the background color.
export const highlight = (argb: string): { fill: ExcelJS.FillPattern } => ({
  fill: { type: "pattern", pattern: "solid", bgColor: { argb } },
});

// Height of a row whose longest text wraps after the given number of characters.
export function wrappedHeight(length: number, lineLength: number): number {
  return Math.max(ROW_HEIGHT, Math.ceil(length / lineLength) * WRAPPED_LINE_HEIGHT);
}

export interface Heading {
  text: string;
  help: string;
  columns: number;
}

export function title(sheet: ExcelJS.Worksheet, { text, help, columns }: Heading): void {
  sheet.mergeCells(1, 1, 1, columns);
  Object.assign(sheet.getCell("A1"), {
    value: text,
    font: {
      name: FONT,
      size: TITLE_SIZE,
      bold: true,
      color: { argb: NAVY },
    },
  });
  Object.assign(sheet.getRow(1), { height: TITLE_HEIGHT });
  sheet.mergeCells(2, 1, 2, columns);
  Object.assign(sheet.getCell("A2"), {
    value: help,
    alignment: { wrapText: true, vertical: "middle" },
    font: {
      name: FONT,
      size: TEXT_SIZE,
      color: { argb: SLATE },
    },
  });
  Object.assign(sheet.getRow(2), { height: TITLE_HEIGHT });
}

// Freezes the title, the header and the first columns.
export function freeze(sheet: ExcelJS.Worksheet, xSplit: number, zoomScale: number): void {
  const view = { state: "frozen" as const, ySplit: HEADER_ROW, xSplit };
  Object.assign(sheet, {
    views: [{ ...view, showGridLines: false, zoomScale }],
  });
}

interface ColumnSpec {
  name: string;
  width: number;
}

export interface TableSpec {
  name: string;
  columns: readonly ColumnSpec[];
  rows: ExcelJS.CellValue[][];
}

function styleRows(sheet: ExcelJS.Worksheet): void {
  sheet.eachRow((row, number) => {
    if (number < HEADER_ROW) return;
    Object.assign(row, {
      font: { name: FONT, size: TEXT_SIZE },
      alignment: { vertical: "middle", wrapText: true },
      height: number === HEADER_ROW ? HEADER_HEIGHT : ROW_HEIGHT,
    });
  });
}

export function table(sheet: ExcelJS.Worksheet, { name, columns, rows }: TableSpec): void {
  sheet.addTable({
    name,
    ref: "A4",
    headerRow: true,
    totalsRow: false,
    style: { theme: "TableStyleMedium2", showRowStripes: true },
    columns: columns.map((column) => ({
      name: column.name,
      filterButton: true,
    })),
    rows,
  });
  Object.assign(sheet, { columns: columns.map(({ width }) => ({ width })) });
  styleRows(sheet);
  const header = {
    name: FONT,
    size: TEXT_SIZE,
    bold: true,
    color: { argb: WHITE },
  };
  Object.assign(sheet.getRow(HEADER_ROW), { font: header });
  freeze(sheet, 2, TABLE_ZOOM);
}

export function ratingColors(sheet: ExcelJS.Worksheet, range: string): void {
  sheet.addConditionalFormatting({
    ref: range,
    rules: [
      {
        type: "colorScale",
        priority: 2,
        cfvo: [
          { type: "num", value: 0 },
          { type: "num", value: MID_RATING },
          { type: "num", value: TOP_RATING },
        ],
        color: [{ argb: RED }, { argb: YELLOW }, { argb: GREEN }],
      },
    ],
  });
}

export function resultColors(sheet: ExcelJS.Worksheet, range: string, cell: string): void {
  sheet.addConditionalFormatting({
    ref: range,
    rules: LEVEL_NAMES.map((level, index) => ({
      type: "expression" as const,
      priority: index + 1,
      formulae: [`${cell}=${quote(level)}`],
      style: {
        ...highlight(required(COLORS[index])),
        font: { color: { argb: NAVY } },
      },
    })),
  });
}

export function markNewSkills(
  sheet: ExcelJS.Worksheet,
  column: number,
  skills: MatrixData["skills"],
): void {
  for (const [index, skill] of skills.entries())
    if (skillOrigin(skill) === "Новый навык")
      Object.assign(sheet.getCell(index + FIRST_DATA_ROW, column), { fill: solidFill(YELLOW) });
}
