import type ExcelJS from "exceljs";

import { required } from "../../logic/required.ts";
import {
  type Assessment,
  type Competency,
  type Employee,
  finalRating,
  MAX_RATING,
} from "../../logic/unified-model.ts";
import { ROLES } from "../catalog-files.ts";
import { formula, letter } from "./style.ts";

export interface DetailRow {
  row: number;
  assessment: Assessment;
  skill: Competency;
  employee: Employee;
}

interface RoleCell {
  row: number;
  role: string;
  weight: number;
  weightCell: string;
  assessment: Assessment;
  rating: number | null;
}

// Formula of a calculated column with its value at the time of the build.
type Calculation = [expression: string, result: number];

const valid = (cell: string) => `AND(ISNUMBER(${cell}),${cell}>=0,${cell}<=${MAX_RATING})`;
const broken = (cell: string) => `AND(${cell}<>"",NOT(${valid(cell)}))`;
const anyBroken = (row: number) => `OR(${broken(`G${row}`)},${broken(`H${row}`)})`;
const share = (weight: number, rating: number | null) => (weight * (rating ?? 0)) / MAX_RATING;
const pointsFormula = (cell: string, weightCell: string) =>
  `IF(${valid(cell)},${weightCell}*${cell}/${MAX_RATING},0)`;
const weightIf = (condition: string, weightCell: string) => `IF(${condition},${weightCell},0)`;

// Groups of role columns in the order of the sheet.
export const GROUPS: {
  name: string;
  calculate: (cell: RoleCell) => Calculation;
}[] = [
  {
    name: "Вес",
    calculate: ({ row, role, weight }) => [
      `IFERROR(INDEX(Competencies[${role}],MATCH(D${row},Competencies[ID навыка],0)),0)`,
      weight,
    ],
  },
  {
    name: "Баллы",
    calculate: ({ row, weight, weightCell, rating }) => [
      `IF(ISNUMBER(I${row}),${weightCell}*I${row}/${MAX_RATING},0)`,
      share(weight, rating),
    ],
  },
  {
    name: "Самооценка",
    calculate: ({ row, weight, weightCell, assessment }) => [
      pointsFormula(`G${row}`, weightCell),
      share(weight, assessment.self),
    ],
  },
  {
    name: "Лид",
    calculate: ({ row, weight, weightCell, assessment }) => [
      pointsFormula(`H${row}`, weightCell),
      share(weight, assessment.lead),
    ],
  },
  {
    name: "Покрытие",
    calculate: ({ row, weight, weightCell, rating }) => [
      weightIf(`ISNUMBER(I${row})`, weightCell),
      rating === null ? 0 : weight,
    ],
  },
  {
    name: "Проверено",
    calculate: ({ row, weight, weightCell, assessment }) => [
      weightIf(valid(`H${row}`), weightCell),
      assessment.lead === null ? 0 : weight,
    ],
  },
  {
    name: "Сопоставлено",
    calculate: ({ row, weight, weightCell, assessment }) => [
      weightIf(`AND(${valid(`G${row}`)},${valid(`H${row}`)})`, weightCell),
      assessment.self === null || assessment.lead === null ? 0 : weight,
    ],
  },
];

// The first group of role columns is the weight; other formulas refer to it.
export const FIRST_GROUP_COLUMN = 14;

interface Key {
  column: string;
  id: string;
}

function identityCells({ row, assessment, skill, employee }: DetailRow): ExcelJS.CellValue[] {
  const lookup = (table: string, column: string, key: Key) =>
    `INDEX(${table}[${column}],MATCH(${key.column}${row},${table}[${key.id}],0))`;
  const skillKey = { column: "D", id: "ID навыка" };
  const employeeKey = { column: "B", id: "ID сотрудника" };
  const fromCatalogue = (column: string, result: string) =>
    formula(`IFERROR(${lookup("Competencies", column, skillKey)},"Неизвестный навык")`, result);
  return [
    assessment.period,
    employee.id,
    formula(
      `IFERROR(${lookup("Employees", "ФИО", employeeKey)},"Неизвестный сотрудник")`,
      employee.name,
    ),
    skill.id,
    fromCatalogue("Блок", skill.block),
    fromCatalogue("Компетенция", skill.name),
  ];
}

function ratingCells({ row, assessment }: DetailRow): ExcelJS.CellValue[] {
  return [
    assessment.self,
    assessment.lead,
    formula(
      `IF(AND(G${row}="",H${row}=""),"",IF(${anyBroken(row)},"Ошибка оценки",IF(G${row}="",H${row},IF(H${row}="",G${row},MIN(G${row},H${row})))))`,
      finalRating(assessment) ?? "",
    ),
    "Самооценка и оценка лида",
    assessment.note,
    assessment.source,
    formula(
      `IF(COUNTIFS(Assessments[Период],A${row},Assessments[ID сотрудника],B${row},Assessments[ID навыка],D${row})>1,"Повторная оценка",IF(OR(C${row}="Неизвестный сотрудник",E${row}="Неизвестный навык"),"Неизвестный ID",IF(${anyBroken(row)},"Ошибка оценки","OK")))`,
      "OK",
    ),
  ];
}

function roleCells({ row, assessment, skill }: DetailRow): ExcelJS.CellValue[] {
  const rating = finalRating(assessment);
  return GROUPS.flatMap(({ calculate }) =>
    ROLES.map((role, index) => {
      const weight = required(skill.weights[index]);
      const weightCell = `${letter(FIRST_GROUP_COLUMN + index)}${row}`;
      return formula(...calculate({ row, role, weight, weightCell, assessment, rating }));
    }),
  );
}

export function detailValues(source: DetailRow): ExcelJS.CellValue[] {
  const filled = finalRating(source.assessment) === null ? 0 : 1;
  return [
    ...identityCells(source),
    ...ratingCells(source),
    ...roleCells(source),
    formula(`IF(ISNUMBER(I${source.row}),1,0)`, filled),
  ];
}
