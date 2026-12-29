import type ExcelJS from "exceljs";

import { required } from "../../logic/required.ts";
import { type MatrixData, TOTAL_WEIGHT } from "../../logic/unified-model.ts";
import { ROLES } from "../catalog-files.ts";
import { tableRows } from "./sheet-rows.ts";
import { formula, markNewSkills, table, title, wrappedHeight } from "./style.ts";

const NAME_LINE_LENGTH = 53;
const FIRST_ROLE_COLUMN = 4;
const CONTROL_ROW = 3;
const NAME_COLUMN = 3;

const ROLE_WIDTHS = [
  { width: 20 },
  { width: 20 },
  { width: 20 },
  { width: 23 },
  { width: 23 },
  { width: 20 },
  { width: 29 },
];
const CATALOGUE_COLUMNS = [
  { name: "ID навыка", width: 27 },
  { name: "Блок", width: 31 },
  { name: "Компетенция", width: 54 },
  ...ROLES.map((name, index) => ({
    name,
    width: required(ROLE_WIDTHS[index]).width,
  })),
  { name: "Исходный блок", width: 25 },
  { name: "Исходный навык", width: 50 },
];
const HIDDEN_CATALOGUE_COLUMNS = [1, FIRST_ROLE_COLUMN + ROLES.length, CATALOGUE_COLUMNS.length];
const EMPLOYEE_COLUMNS = [
  { name: "ID сотрудника", width: 29 },
  { name: "ФИО", width: 48 },
  { name: "Основная роль", width: 29 },
  { name: "Текущий уровень", width: 23 },
];
const LISTED = [
  { column: 3, list: "Roles" },
  { column: 4, list: "Levels" },
];
const PEOPLE_CONTROL =
  'IF(AND(COUNTA(Employees[ID сотрудника])=ROWS(Employees[ID сотрудника]),SUMPRODUCT(COUNTIF(Employees[ID сотрудника],Employees[ID сотрудника]))=ROWS(Employees[ID сотрудника])),"OK","Ошибка ID сотрудников")';
const CATALOGUE_ERROR = "Ошибка весов или ID";

function weightCondition(role: string): string {
  const range = `Competencies[${role}]`;
  return `SUM(${range})=${TOTAL_WEIGHT},COUNT(${range})=ROWS(${range}),SUMPRODUCT(--(${range}>=0),--(MOD(${range},1)=0))=ROWS(${range})`;
}

/**
The column of a role the book did not have may stay empty; once it is filled, it must add up.
*/
function roleCondition(role: string, isHeld: boolean): string {
  const full = weightCondition(role);
  return isHeld ? full : `OR(SUM(Competencies[${role}])=0,AND(${full}))`;
}

function catalogueControls(catalogue: ExcelJS.Worksheet, data: MatrixData): void {
  Object.assign(catalogue.getCell("A3"), { value: "Контроль" });
  const isHeld = (index: number): boolean => data.roleColumns?.[index] ?? true;
  const conditions = ROLES.map((role, index) => roleCondition(role, isHeld(index))).join(",");
  Object.assign(catalogue.getCell("B3"), {
    value: formula(
      `IFERROR(IF(AND(${conditions},COUNTA(Competencies[ID навыка])=ROWS(Competencies[ID навыка]),SUMPRODUCT(COUNTIF(Competencies[ID навыка],Competencies[ID навыка]))=ROWS(Competencies[ID навыка])),"OK","${CATALOGUE_ERROR}"),"${CATALOGUE_ERROR}")`,
      "OK",
    ),
  });
  for (const [index, role] of ROLES.entries())
    Object.assign(catalogue.getCell(CONTROL_ROW, index + FIRST_ROLE_COLUMN), {
      value: formula(`SUM(Competencies[${role}])`, isHeld(index) ? TOTAL_WEIGHT : 0),
    });
}

function weightValidation(): ExcelJS.DataValidation {
  return {
    type: "whole",
    operator: "between",
    formulae: [0, TOTAL_WEIGHT],
    showErrorMessage: true,
    error: "Вес — целое число от 0 до 1000.",
  };
}

function styleCatalogueRows(catalogue: ExcelJS.Worksheet, data: MatrixData): void {
  for (const [index, row] of tableRows(catalogue).entries()) {
    const { name } = required(data.skills[index]);
    Object.assign(catalogue.getRow(row), { height: wrappedHeight(name.length, NAME_LINE_LENGTH) });
    for (const role of ROLES.keys())
      Object.assign(catalogue.getCell(row, role + FIRST_ROLE_COLUMN), {
        dataValidation: weightValidation(),
      });
  }
}

export function fillCatalogue(catalogue: ExcelJS.Worksheet, data: MatrixData): void {
  title(catalogue, {
    text: "Компетенции и веса",
    help: "Предметные блоки не зависят от ролей. Веса показывают значимость навыка для каждой роли; суммы должны быть равны 1000.",
    columns: 8,
  });
  const rows = data.skills.map((skill) => [
    skill.id,
    skill.block,
    skill.name,
    ...skill.weights,
    skill.sourceBlock,
    skill.sourceName,
  ]);
  table(catalogue, { name: "Competencies", columns: CATALOGUE_COLUMNS, rows });
  for (const column of HIDDEN_CATALOGUE_COLUMNS)
    Object.assign(catalogue.getColumn(column), { hidden: true });
  catalogueControls(catalogue, data);
  styleCatalogueRows(catalogue, data);
  markNewSkills(catalogue, NAME_COLUMN, data.skills);
}

export function fillPeople(people: ExcelJS.Worksheet, data: MatrixData): void {
  title(people, {
    text: "Сотрудники",
    help: "Текущая роль и присвоенный уровень хранятся отдельно от расчётных результатов. Их можно изменить в этой таблице.",
    columns: 4,
  });
  const rows = data.employees.map(({ id, name, role, currentLevel }) => [
    id,
    name,
    role,
    currentLevel,
  ]);
  table(people, { name: "Employees", columns: EMPLOYEE_COLUMNS, rows });
  Object.assign(people.getColumn(1), { hidden: true });
  Object.assign(people.getCell("B3"), {
    value: formula(PEOPLE_CONTROL, "OK"),
  });
  for (const row of tableRows(people))
    for (const { column, list } of LISTED)
      Object.assign(people.getCell(row, column), {
        dataValidation: {
          type: "list",
          allowBlank: true,
          formulae: [list],
          showErrorMessage: true,
        },
      });
}
