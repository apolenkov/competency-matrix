import { required } from "./required.ts";
import {
  type Assessment,
  assessmentKey,
  type Competency,
  type Employee,
  LEVEL_NAMES,
  type MatrixData,
  MAX_RATING,
  TOTAL_WEIGHT,
} from "./unified-model.ts";

const ORIGINAL_ROLE_COUNT = 5;
const FIRST_PERIOD = 200_001;
const LAST_PERIOD = 299_912;
const PERIOD_MONTH_BASE = 100;
const LAST_MONTH = 12;

interface KnownIds {
  skills: Set<string>;
  employees: Set<string>;
}

function checkUniqueIds(items: readonly { id: string }[], description: string): void {
  const ids = items.map((item) => item.id);
  if (ids.some((id) => !id.trim()) || new Set(ids).size !== ids.length)
    throw new Error(`${description}: пустой или повторяющийся ID`);
}

function isWeight(weight: number): boolean {
  return Number.isSafeInteger(weight) && weight >= 0;
}

function checkSkill(skill: Competency, roleCount: number): void {
  const isNamed = [skill.name, skill.block].every((text) => text.trim() !== "");
  const isWeighted =
    skill.weights.length === roleCount && skill.weights.every((weight) => isWeight(weight));
  if (!isNamed || !isWeighted) throw new Error(`Некорректный навык или вес: ${skill.id}`);
}

function checkRoleSum(role: number, data: MatrixData, roles: readonly string[]): void {
  const name = required(roles[role]);
  const sum = data.skills.reduce((total, skill) => total + required(skill.weights[role]), 0);
  // Five roles were present in every edition. Later ones can be missing in older books.
  if (data.roleColumns?.[role] === false && role >= ORIGINAL_ROLE_COUNT) {
    // A role added after the book was written stays out of it: the sum of such a role is 0.
    if (sum !== 0)
      throw new Error(`${name}: в книге нет колонки этой роли, но её веса заполнены: сумма ${sum}`);
    return;
  }
  // The column of an old role must carry its weights: a renamed, cleared or zeroed column is not
  // a new empty role.
  if (sum !== TOTAL_WEIGHT)
    throw new Error(
      `${name}: сумма весов ${sum}, ожидается ${TOTAL_WEIGHT}: пустой или обнулённый столбец прежней роли`,
    );
}

function isEmptyOrListed(value: string, list: readonly string[]): boolean {
  return !value || list.includes(value);
}

function checkEmployee({ id, name, role, currentLevel }: Employee, roles: readonly string[]): void {
  const isListed = isEmptyOrListed(role, roles) && isEmptyOrListed(currentLevel, LEVEL_NAMES);
  if (!isListed || !name.trim()) throw new Error(`Некорректный сотрудник: ${id}`);
}

function isPeriod(period: number): boolean {
  if (!Number.isSafeInteger(period) || period < FIRST_PERIOD || period > LAST_PERIOD) return false;
  const month = period % PERIOD_MONTH_BASE;
  return month >= 1 && month <= LAST_MONTH;
}

function isRating(rating: number | null): boolean {
  return rating === null || (Number.isFinite(rating) && rating >= 0 && rating <= MAX_RATING);
}

function checkAssessment(row: Assessment, key: string, known: KnownIds): void {
  if (!known.skills.has(row.skillId) || !known.employees.has(row.employeeId))
    throw new Error(`Оценка с неизвестным ID: ${key}`);
  if (!isPeriod(row.period)) throw new Error(`Некорректный период: ${row.period}`);
  if ([row.self, row.lead].some((rating) => !isRating(rating)))
    throw new Error(`Оценка вне диапазона 0–3: ${key}`);
}

function checkAssessments(data: MatrixData): void {
  const known = {
    skills: new Set(data.skills.map((skill) => skill.id)),
    employees: new Set(data.employees.map((employee) => employee.id)),
  };
  const keys = new Set<string>();
  for (const row of data.assessments) {
    const key = assessmentKey(row);
    if (keys.has(key)) throw new Error(`Повторная оценка: ${key}`);
    keys.add(key);
    checkAssessment(row, key, known);
  }
}

function isBreakingOrder(threshold: number, index: number, all: readonly number[]): boolean {
  const isOutside = !Number.isFinite(threshold) || threshold < 0 || threshold > 1;
  return isOutside || (index > 0 && threshold <= required(all[index - 1]));
}

function checkThresholds(thresholds: readonly number[]): void {
  const isSized = thresholds.length === LEVEL_NAMES.length && thresholds[0] === 0;
  if (!isSized || thresholds.some((value, index) => isBreakingOrder(value, index, thresholds)))
    throw new Error("Пороги должны строго возрастать от 0 до 100%");
}

export function validateMatrix(data: MatrixData, roles: readonly string[]): void {
  checkUniqueIds(data.skills, "Навыки");
  checkUniqueIds(data.employees, "Сотрудники");
  for (const skill of data.skills) checkSkill(skill, roles.length);
  for (const role of roles.keys()) checkRoleSum(role, data, roles);
  for (const employee of data.employees) checkEmployee(employee, roles);
  checkAssessments(data);
  checkThresholds(data.thresholds);
}
