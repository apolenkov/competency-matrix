import type ExcelJS from "exceljs";

import { evaluateRole, type RoleResult } from "../../logic/evaluate-role.ts";
import { type Employee, LEVEL_NAMES, type MatrixData } from "../../logic/unified-model.ts";
import { formula } from "./style.ts";

export interface SummarySlot {
  period: number;
  employee: Employee;
  role: string;
  roleIndex: number;
}

interface SummaryContext extends SummarySlot {
  row: number;
  result: RoleResult;
  sum: (group: string) => string;
}

function contextOf(data: MatrixData, slot: SummarySlot, row: number): SummaryContext {
  const query = {
    period: slot.period,
    employeeId: slot.employee.id,
    role: slot.roleIndex,
  };
  const sum = (group: string) =>
    `SUMIFS(Assessments[${group} · ${slot.role}],Assessments[Период],A${row},Assessments[ID сотрудника],B${row})`;
  return { ...slot, row, result: evaluateRole(data, query), sum };
}

const employeeValue = (column: string, row: number) =>
  `INDEX(Employees[${column}],MATCH(B${row},Employees[ID сотрудника],0))`;
const orBlank = (value: string) => `IF(${value}="","",${value})`;

function identityCells({ row, period, employee, role }: SummaryContext): ExcelJS.CellValue[] {
  const current = employeeValue("Текущий уровень", row);
  return [
    period,
    employee.id,
    formula(employeeValue("ФИО", row), employee.name),
    role,
    formula(orBlank(employeeValue("Основная роль", row)), employee.role),
    formula(
      `IF(D${row}=E${row},${orBlank(current)},"")`,
      role === employee.role ? employee.currentLevel : "",
    ),
  ];
}

function scoreCells({ row, role, result, sum }: SummaryContext): ExcelJS.CellValue[] {
  return [
    formula(`ROUND(${sum("Самооценка")},1)`, result.selfPoints),
    formula(`ROUND(${sum("Лид")},1)`, result.leadPoints),
    formula(`ROUND(${sum("Баллы")},1)`, result.points),
    formula(`SUM(Competencies[${role}])`, result.maximum),
    formula(`IFERROR(I${row}/J${row},0)`, result.percentage),
    formula(`IFERROR(${sum("Покрытие")}/J${row},0)`, result.coverage),
    formula(`IFERROR(${sum("Проверено")}/J${row},0)`, result.leadCoverage),
  ];
}

const PRECONDITIONS = `OR('Компетенции и веса'!$B$3<>"OK",'Сотрудники'!$B$3<>"OK",'Правила'!$F$11<>"OK")`;
const rowErrors = (row: number) =>
  `COUNTIFS(Assessments[Период],A${row},Assessments[ID сотрудника],B${row},Assessments[Контроль],"<>OK")>0`;

function levelCell({ row, result }: SummaryContext): ExcelJS.CellValue {
  return formula(
    `IF(${PRECONDITIONS},"Ошибка правил или весов",IF(${rowErrors(row)},"Ошибка данных",IF(L${row}<1,"Неполная оценка",IF(I${row}=0,"Нет знаний по роли",LOOKUP(K${row},GradeRules[Порог],GradeRules[Уровень])))))`,
    result.level,
  );
}

// Spreadsheet text with the skills and points that still wait for a review.
function pendingNote({ row, role }: SummaryContext): string {
  const criteria = `Assessments[Период],A${row},Assessments[ID сотрудника],B${row},Assessments[Самооценка],"<>",Assessments[Оценка лида],"",Assessments[Вес · ${role}],">0",Assessments[Контроль],"OK"`;
  const count = `COUNTIFS(${criteria})`;
  const points = `ROUND(SUMIFS(Assessments[Баллы · ${role}],${criteria}),1)`;
  return `IF(${count}>0,CHAR(10)&"Навыков без ревью: "&${count}&CHAR(10)&"Баллов без ревью: "&${points},"")`;
}

// Status text for the built value; the spreadsheet formula repeats it.
function statusText({ status, pendingReviewCount, pendingReviewPoints }: RoleResult): string {
  const pending = `\nНавыков без ревью: ${pendingReviewCount}\nБаллов без ревью: ${pendingReviewPoints}`;
  return pendingReviewCount === 0 ? status : status + pending;
}

function statusCell(context: SummaryContext): ExcelJS.CellValue {
  const { row, result, sum } = context;
  return formula(
    `IF(${PRECONDITIONS},"Проверьте справочники",IF(${rowErrors(row)},"Проверьте детализацию",IF(L${row}<1,"Не все навыки оценены",IF(${sum("Сопоставлено")}<J${row},"Предварительно","Проверено лидом"))&${pendingNote(context)}))`,
    statusText(result),
  );
}

// Steps between the assigned level and the level by the matrix; blank when they cannot be compared.
function levelDifference(
  { role, currentLevel }: Employee,
  evaluated: string,
  result: RoleResult,
): number | "" {
  const isComparable =
    role === evaluated &&
    currentLevel !== "" &&
    result.coverage === 1 &&
    LEVEL_NAMES.includes(result.level);
  return isComparable ? LEVEL_NAMES.indexOf(result.level) - LEVEL_NAMES.indexOf(currentLevel) : "";
}

function differenceCell({ row, employee, role, result }: SummaryContext): ExcelJS.CellValue {
  return formula(
    `IF(OR(F${row}="",L${row}<1),"",IFERROR(MATCH(N${row},GradeRules[Уровень],0)-MATCH(F${row},GradeRules[Уровень],0),""))`,
    levelDifference(employee, role, result),
  );
}

export function summaryRow(data: MatrixData, slot: SummarySlot, row: number): ExcelJS.CellValue[] {
  const context = contextOf(data, slot, row);
  return [
    ...identityCells(context),
    ...scoreCells(context),
    levelCell(context),
    statusCell(context),
    differenceCell(context),
  ];
}
