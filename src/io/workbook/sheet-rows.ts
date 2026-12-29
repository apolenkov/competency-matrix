import type ExcelJS from "exceljs";

// Tables of every sheet have their header in row 4 and their data from row 5.
export const HEADER_ROW = 4;
export const FIRST_DATA_ROW = 5;

export function sheetOf(workbook: ExcelJS.Workbook, name: string): ExcelJS.Worksheet {
  const sheet = workbook.getWorksheet(name);
  if (!sheet) throw new Error(`Нет листа ${name}`);
  return sheet;
}

export interface SheetRow {
  row: ExcelJS.Row;
  number: number;
}

// Rows below the header that hold anything, as eachRow visits them.
export function dataRows(sheet: ExcelJS.Worksheet): SheetRow[] {
  const rows: SheetRow[] = [];
  sheet.eachRow((row, number) => {
    if (number >= FIRST_DATA_ROW) rows.push({ row, number });
  });
  return rows;
}

export function numbers(first: number, last: number): number[] {
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
}

// Numbers of all table rows of a sheet, empty ones included.
export function tableRows(sheet: ExcelJS.Worksheet): number[] {
  return numbers(FIRST_DATA_ROW, sheet.rowCount);
}
