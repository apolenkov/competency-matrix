import type ExcelJS from "exceljs";

import { required } from "../../logic/required.ts";
import { type Competency, type MatrixData, MAX_RATING } from "../../logic/unified-model.ts";
import { ROLES } from "../catalog-files.ts";
import { DETAIL } from "./columns.ts";
import { detailValues, FIRST_GROUP_COLUMN, GROUPS } from "./detail-formulas.ts";
import { FIRST_DATA_ROW, numbers, tableRows } from "./sheet-rows.ts";
import {
  formula,
  freeze,
  GREY,
  highlight,
  markNewSkills,
  ratingColors,
  RED,
  solidFill,
  table,
  title,
  wrappedHeight,
  YELLOW,
} from "./style.ts";

const BASE_COLUMNS = [
  { name: "Период", width: 11 },
  { name: "ID сотрудника", width: 27 },
  { name: "ФИО", width: 34 },
  { name: "ID навыка", width: 27 },
  { name: "Блок", width: 30 },
  { name: "Компетенция", width: 58 },
  { name: "Самооценка", width: 13 },
  { name: "Оценка лида", width: 15 },
  { name: "Итоговая", width: 12 },
  { name: "Метод оценки", width: 26 },
  { name: "Примечание", width: 45 },
  { name: "Источник", width: 40 },
  { name: "Контроль", width: 22 },
];
const GROUP_WIDTH = 20;
const DETAIL_COLUMNS = [
  ...BASE_COLUMNS,
  ...GROUPS.flatMap(({ name }) =>
    ROLES.map((role) => ({ name: `${name} · ${role}`, width: GROUP_WIDTH })),
  ),
  { name: "Оценка заполнена", width: 14 },
];
// Identifiers, source, method, control, role groups and the filled flag stay out of sight.
const HIDDEN_COLUMNS = [
  DETAIL.employee,
  DETAIL.skill,
  DETAIL.method,
  DETAIL.source,
  DETAIL.control,
  DETAIL_COLUMNS.length,
  ...numbers(FIRST_GROUP_COLUMN, FIRST_GROUP_COLUMN + GROUPS.length * ROLES.length - 1),
];
const NOTE_LENGTH = 105;
const NAME_LINE_LENGTH = 50;
const RATING_COLUMNS = [DETAIL.self, DETAIL.lead];
const SHADED_COLUMNS = [...RATING_COLUMNS, DETAIL.total];
const LISTED = [
  { column: DETAIL.employee, list: "EmployeeIds" },
  { column: DETAIL.skill, list: "SkillIds" },
];
const FROZEN_COLUMNS = DETAIL.fullName;
const DETAIL_ZOOM = 80;
const TITLE_COLUMNS = 13;

function detailRows(data: MatrixData, skills: ReadonlyMap<string, Competency>) {
  const employees = new Map(data.employees.map((employee) => [employee.id, employee]));
  return data.assessments.map((assessment, index) =>
    detailValues({
      row: index + FIRST_DATA_ROW,
      assessment,
      skill: required(skills.get(assessment.skillId), assessment.skillId),
      employee: required(employees.get(assessment.employeeId), assessment.employeeId),
    }),
  );
}

function ratingValidation(): ExcelJS.DataValidation {
  return {
    type: "whole",
    operator: "between",
    formulae: [0, MAX_RATING],
    allowBlank: true,
    showErrorMessage: true,
    error: "Введите целую оценку 0–3 или оставьте пустым.",
  };
}

function styleRow(detail: ExcelJS.Worksheet, row: number, textLength: number): void {
  Object.assign(detail.getRow(row), { height: wrappedHeight(textLength, NAME_LINE_LENGTH) });
  for (const column of SHADED_COLUMNS) {
    Object.assign(detail.getCell(row, column), { numFmt: "General", fill: solidFill(GREY) });
  }
  for (const column of RATING_COLUMNS)
    Object.assign(detail.getCell(row, column), { dataValidation: ratingValidation() });
  for (const { column, list } of LISTED)
    Object.assign(detail.getCell(row, column), {
      dataValidation: {
        type: "list",
        formulae: [list],
        showErrorMessage: true,
      },
    });
}

interface Highlight {
  column: string;
  priority: number;
  condition: string;
  color: string;
}

const HIGHLIGHTS: Highlight[] = [
  {
    column: "H",
    priority: 3,
    condition: 'AND(ISNUMBER(G5),H5="")',
    color: YELLOW,
  },
  {
    column: "G",
    priority: 1,
    condition: "AND(ISNUMBER(G5),ISNUMBER(H5),G5>H5)",
    color: RED,
  },
];

function highlights(detail: ExcelJS.Worksheet): void {
  for (const { column, priority, condition, color } of HIGHLIGHTS)
    detail.addConditionalFormatting({
      ref: `${column}${FIRST_DATA_ROW}:${column}${detail.rowCount}`,
      rules: [
        {
          type: "expression",
          priority,
          formulae: [condition],
          style: highlight(color),
        },
      ],
    });
}

function controls(detail: ExcelJS.Worksheet): void {
  for (const column of HIDDEN_COLUMNS) Object.assign(detail.getColumn(column), { hidden: true });
  Object.assign(detail.getCell("M3"), {
    value: formula('IF(COUNTIF(Assessments[Контроль],"<>OK")=0,"OK","Проверьте строки")', "OK"),
  });
}

export function fillDetail(detail: ExcelJS.Worksheet, data: MatrixData): void {
  const skills = new Map(data.skills.map((skill) => [skill.id, skill]));
  const rows = detailRows(data, skills);
  title(detail, {
    text: "Детализация оценок",
    help: "Одна строка на навык сотрудника за период. Жёлтая ячейка лида — заполненная самооценка ожидает ревью. Итог, блоки и баллы рассчитываются автоматически.",
    columns: TITLE_COLUMNS,
  });
  table(detail, { name: "Assessments", columns: DETAIL_COLUMNS, rows });
  freeze(detail, FROZEN_COLUMNS, DETAIL_ZOOM);
  controls(detail);
  const rowSkills = data.assessments.map((row) => required(skills.get(row.skillId), row.skillId));
  for (const [index, row] of tableRows(detail).entries()) {
    const noted = required(data.assessments[index]).note;
    styleRow(detail, row, noted ? NOTE_LENGTH : required(rowSkills[index]).name.length);
  }
  ratingColors(detail, `G${FIRST_DATA_ROW}:I${detail.rowCount}`);
  highlights(detail);
  markNewSkills(detail, DETAIL.skillName, rowSkills);
}
