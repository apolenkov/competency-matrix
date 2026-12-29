// The summary sheet as Excel calculates it against the independent calculation of the model.
import assert from "node:assert/strict";

import { ROLES } from "../io/catalog-files.ts";
import { numbers } from "../io/workbook/sheet-rows.ts";
import { evaluateRole, type RoleResult } from "../logic/evaluate-role.ts";
import { required } from "../logic/required.ts";
import { type Employee, LEVEL_NAMES, type MatrixData } from "../logic/unified-model.ts";
import type { Excel } from "./excel-bridge.check.ts";

const RESULT_COUNT = 5 * ROLES.length;
const REPORT = `calculate full
set report to ""
repeat with r from 5 to ${RESULT_COUNT + 4}
repeat with c from 7 to 16
set v to value of cell c of row r of worksheet "Сводка по ролям" of w
set report to report & (v as text) & "|"
end repeat
set report to report & (character id 30)
end repeat
return report`;

const decimal = (text: string) => Number(text.replace(",", "."));

function checkNumbers(cells: readonly string[], expected: RoleResult, index: number): void {
  const values = [
    expected.selfPoints,
    expected.leadPoints,
    expected.points,
    expected.maximum,
    expected.percentage,
    expected.coverage,
    expected.leadCoverage,
  ];
  for (const [column, value] of values.entries()) {
    const shown = required(cells[column]);
    assert.ok(
      Math.abs(decimal(shown) - value) < 0.000001,
      `Строка ${index + 5}, столбец ${column + 7}: ${shown} != ${value}`,
    );
  }
}

function statusOf({ status, pendingReviewCount, pendingReviewPoints }: RoleResult): string {
  const pending = `\nНавыков без ревью: ${pendingReviewCount}\nБаллов без ревью: ${pendingReviewPoints}`;
  return pendingReviewCount > 0 ? status + pending : status;
}

function differenceOf(employee: Employee, role: number, expected: RoleResult): number | "" {
  const isComparable =
    role === ROLES.indexOf(employee.role) &&
    employee.currentLevel !== "" &&
    expected.coverage === 1 &&
    LEVEL_NAMES.includes(expected.level);
  return isComparable
    ? LEVEL_NAMES.indexOf(expected.level) - LEVEL_NAMES.indexOf(employee.currentLevel)
    : "";
}

function checkRow(data: MatrixData, cells: readonly string[], index: number): void {
  const employee = required(data.employees[Math.floor(index / ROLES.length)]);
  const role = index % ROLES.length;
  const expected = evaluateRole(data, { period: 202_609, employeeId: employee.id, role });
  checkNumbers(cells, expected, index);
  assert.equal(cells[7], expected.level);
  assert.equal(required(cells[8]).replaceAll(",", "."), statusOf(expected));
  const difference = differenceOf(employee, role, expected);
  if (difference === "") assert.equal(cells[9], "");
  else assert.equal(decimal(required(cells[9])), difference);
}

export function checkResults(excel: Excel, data: MatrixData): string {
  const rows = excel
    .apple(REPORT)
    .split(String.fromCodePoint(30))
    .map((line) => line.split("|"));
  const indices = numbers(0, RESULT_COUNT - 1);
  for (const index of indices) checkRow(data, required(rows[index]), index);
  return `${RESULT_COUNT}/${RESULT_COUNT} результатов Excel совпали с независимым числовым расчётом: баллы, максимум, проценты, покрытие, проверка и уровень.`;
}

export function checkRoleFilter(excel: Excel, base: number): string {
  const visible = excel.apple(
    `autofilter range range "A4:P${RESULT_COUNT + 4}" of worksheet "Сводка по ролям" of w field 4 criteria1 "Каталогизатор"\nset n to 0\nrepeat with r from 5 to ${RESULT_COUNT + 4}\nif hidden of entire row of range ("A" & r) of worksheet "Сводка по ролям" of w is false then set n to n + 1\nend repeat\nreturn n`,
  );
  assert.equal(Number(visible), 5);
  assert.equal(Number(excel.value("Сводка по ролям", "I7")), base);
  assert.equal(excel.value("Детальный", "M3"), "OK");
  excel.apple(
    'activate object worksheet "Сводка по ролям" of w\nset zoom of active window to 90\nset scroll row of active window to 5\nsave w',
  );
  return "Фильтр по роли «Каталогизатор» показывает пять сотрудников; исходные данные после проверок восстановлены, книга сохранена в Excel.";
}
