import ExcelJS from "exceljs";

import { LEVEL_NAMES, type MatrixData } from "../logic/unified-model.ts";
import { validateMatrix } from "../logic/validate-matrix.ts";
import { ROLES } from "./catalog-files.ts";
import { fillDetail } from "./workbook/detail.ts";
import { fillCatalogue, fillPeople } from "./workbook/directories.ts";
import { fillMap } from "./workbook/map.ts";
import { fillRules } from "./workbook/rules.ts";
import { FIRST_DATA_ROW, HEADER_ROW } from "./workbook/sheet-rows.ts";
import { NAVY } from "./workbook/style.ts";
import { fillSummary } from "./workbook/summary.ts";

const LIST_COLUMNS = { roles: 1, levels: 2, periods: 3, roleColumns: 4 };

function addSheets(workbook: ExcelJS.Workbook) {
  return {
    rules: workbook.addWorksheet("Правила", {
      properties: { tabColor: { argb: NAVY } },
    }),
    summary: workbook.addWorksheet("Сводка по ролям"),
    map: workbook.addWorksheet("Карта навыков"),
    detail: workbook.addWorksheet("Детальный"),
    catalogue: workbook.addWorksheet("Компетенции и веса"),
    people: workbook.addWorksheet("Сотрудники"),
    lists: workbook.addWorksheet("_Списки", { state: "veryHidden" }),
  };
}

function periodsOf(data: MatrixData): number[] {
  const periods = [...new Set(data.assessments.map((row) => row.period))].toSorted((a, b) => a - b);
  if (periods.length === 0) throw new Error("Нет периодов оценки");
  return periods;
}

function fillColumn(
  sheet: ExcelJS.Worksheet,
  column: number,
  values: readonly ExcelJS.CellValue[],
) {
  for (const [index, value] of values.entries())
    Object.assign(sheet.getCell(index + 1, column), { value });
}

function addNames(workbook: ExcelJS.Workbook, data: MatrixData, periodCount: number): void {
  const names = workbook.definedNames;
  names.add(`'_Списки'!$A$1:$A$${ROLES.length}`, "Roles");
  names.add("'_Списки'!$B$1:$B$4", "Levels");
  names.add(`'_Списки'!$C$1:$C$${periodCount}`, "Periods");
  const lastEmployee = data.employees.length + HEADER_ROW;
  names.add(`'Сотрудники'!$A$${FIRST_DATA_ROW}:$A$${lastEmployee}`, "EmployeeIds");
  const lastSkill = data.skills.length + HEADER_ROW;
  names.add(`'Компетенции и веса'!$A$${FIRST_DATA_ROW}:$A$${lastSkill}`, "SkillIds");
}

export function createMatrixWorkbook(data: MatrixData): ExcelJS.Workbook {
  validateMatrix(data, ROLES);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "competency-matrix";
  workbook.title = "Матрица компетенций v7";
  workbook.calcProperties.fullCalcOnLoad = true;
  const sheets = addSheets(workbook);
  const periods = periodsOf(data);
  fillColumn(sheets.lists, LIST_COLUMNS.roles, ROLES);
  fillColumn(sheets.lists, LIST_COLUMNS.levels, LEVEL_NAMES);
  fillColumn(sheets.lists, LIST_COLUMNS.periods, periods);
  // The mark the reader needs to take the grown book back as the book it still is: which roles
  // the data really has a column of, 1 for yes and 0 for no.
  fillColumn(
    sheets.lists,
    LIST_COLUMNS.roleColumns,
    ROLES.map((_, role) => ((data.roleColumns?.[role] ?? true) ? 1 : 0)),
  );
  addNames(workbook, data, periods.length);
  fillRules(sheets.rules, data);
  fillCatalogue(sheets.catalogue, data);
  fillPeople(sheets.people, data);
  fillDetail(sheets.detail, data);
  fillSummary(sheets.summary, data, periods);
  fillMap(sheets.map, data, periods);
  return workbook;
}
