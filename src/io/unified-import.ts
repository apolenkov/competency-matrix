import ExcelJS from "exceljs";

import { required } from "../logic/required.ts";
import {
  type Assessment,
  assessmentKey,
  type Competency,
  type Employee,
  hasRoleWeights,
  type MatrixData,
} from "../logic/unified-model.ts";
import { validateMatrix } from "../logic/validate-matrix.ts";
import { ROLES } from "./catalog-files.ts";
import { DETAIL, THRESHOLDS } from "./workbook/columns.ts";
import { dataRows, HEADER_ROW, sheetOf } from "./workbook/sheet-rows.ts";

const LEGACY_LEVELS: Readonly<Record<string, string>> = {
  Джун: "Junior",
  Мидл: "Middle",
  Сеньор: "Senior",
  "Сеньор+": "Senior+",
};
const canonicalLevel = (value: string) => LEGACY_LEVELS[value] ?? value;

// Columns of the catalogue sheet. The role columns follow the header of the book: a book written
// before a role appeared simply has no column for it, and the weight of that role stays empty.
const SKILL = {
  id: 1,
  block: 2,
  name: 3,
};
const SOURCE_BLOCK = "Исходный блок";
const SOURCE_NAME = "Исходный навык";

interface CatalogueColumns {
  readonly weights: readonly number[];
  readonly roleColumns: readonly boolean[];
  readonly sourceBlock: number;
  readonly sourceName: number;
  readonly inputs: readonly number[];
}

function headerColumns(sheet: ExcelJS.Worksheet): Map<string, number> {
  const columns = new Map<string, number>();
  sheet.getRow(HEADER_ROW).eachCell((cell, column) => {
    const text = cell.text.trim();
    if (text !== "" && !columns.has(text)) columns.set(text, column);
  });
  return columns;
}

// The columns between the skill name and the source block are the columns of the roles. A role
// missing in the middle of the row of columns means a removed or renamed column of an old role:
// only the newest roles, added after the book was written, may be missing at the end.
function checkRoleColumns(header: Map<string, number>, sourceBlock: number): void {
  const roleColumns = ROLES.map((role) => header.has(role));
  const foreign = [...header].filter(
    ([text, column]) => column > SKILL.name && column < sourceBlock && !ROLES.includes(text),
  );
  if (foreign.length > 0)
    throw new Error(
      `Компетенции и веса: колонка «${required(foreign[0])[0]}» не совпадает ни с одной ролью — проверьте, не переименован ли столбец роли`,
    );
  const first = roleColumns.indexOf(false);
  if (first !== -1 && roleColumns.slice(first).includes(true))
    throw new Error(
      `Компетенции и веса: нет колонки роли «${required(ROLES[first])}», но есть колонки ролей после неё`,
    );
}

function catalogueColumns(sheet: ExcelJS.Worksheet): CatalogueColumns {
  const header = headerColumns(sheet);
  const sourceBlock = header.get(SOURCE_BLOCK);
  const sourceName = header.get(SOURCE_NAME);
  if (sourceBlock === undefined || sourceName === undefined)
    throw new Error("Компетенции и веса: нет колонок исходного блока или исходного навыка");
  checkRoleColumns(header, sourceBlock);
  const weights = ROLES.map((role) => header.get(role) ?? 0);
  const roleColumns = ROLES.map((role) => header.has(role));
  const inputs = Object.values({
    ...SKILL,
    ...Object.fromEntries(
      weights.filter((column) => column !== 0).map((column, index) => [index, column]),
    ),
    sourceBlock,
    sourceName,
  });
  return { weights, roleColumns, sourceBlock, sourceName, inputs };
}

// Column D of the hidden lists sheet: whether the book holds the column of each role, 1 for yes
// and 0 for no. The export writes it, because it grows the book by a column of the role added
// after the book was written before that column holds anything — and such a book must be read
// back as the book it still is.
const LISTS_SHEET = "_Списки";
const ROLE_COLUMNS_COLUMN = 4;

function markRoleColumns(
  workbook: ExcelJS.Workbook,
  columns: readonly boolean[],
): boolean[] | undefined {
  const lists = workbook.getWorksheet(LISTS_SHEET);
  if (lists === undefined) return undefined;
  const marks = columns.map((held, role) =>
    held ? lists.getCell(role + 1, ROLE_COLUMNS_COLUMN).value : 0,
  );
  return marks.some((mark) => mark !== 0 && mark !== 1)
    ? undefined
    : marks.map((mark) => mark === 1);
}

// A book the older export wrote carries no mark: here a trailing column of pure zeros is read as
// no column, the way it stood in the book before the export grew it. A zeroed column of an old
// role stands before weighted ones, keeps its column here and stays refused by validateMatrix.
function trimmedRoleColumns(held: readonly boolean[], skills: readonly Competency[]): boolean[] {
  let last = -1;
  for (const role of ROLES.keys()) if (hasRoleWeights(skills, role)) last = role;
  return held.map((column, role) => column && role <= last);
}

// Columns of the employee sheet.
const PERSON = { id: 1, name: 2, role: 3, level: 4 };
const EDITED = [DETAIL.self, DETAIL.lead, DETAIL.note, DETAIL.source];
const CORPORATE_BLOCK = "Корп.системы";

// The value of a cell; a formula gives its stored result, an empty result counts as no value.
function storedValue(cell: ExcelJS.Cell): ExcelJS.CellValue {
  if (cell.type !== ExcelJS.ValueType.Formula) return cell.value;
  const stored: unknown = cell.result;
  if (stored === undefined)
    throw new Error(
      `Формула ${cell.address} не пересчитана: сохраните книгу после пересчёта в Excel`,
    );
  return cell.result === "" ? null : cell.result;
}

function isBlank(value: ExcelJS.CellValue): boolean {
  return value == null || value === "";
}

function hasInput(row: ExcelJS.Row, columns: readonly number[]): boolean {
  return columns.some((column) => !isBlank(row.getCell(column).value));
}

interface ParsedSkill {
  id: string;
  // Undefined for a corporate skill that the matrix no longer holds.
  skill: Competency | undefined;
}

function weightAt(row: ExcelJS.Row, column: number): number {
  if (column === 0) return 0;
  const value = storedValue(row.getCell(column));
  return isBlank(value) ? 0 : (value as number);
}

function corporateSkill(row: ExcelJS.Row, id: string, columns: CatalogueColumns): ParsedSkill {
  if (columns.weights.some((column) => weightAt(row, column) !== 0))
    throw new Error(`Корпоративный навык имеет ненулевые веса и не может быть исключён: ${id}`);
  return { id, skill: undefined };
}

function skillOf(row: ExcelJS.Row, id: string, columns: CatalogueColumns): Competency {
  return {
    id,
    block: row.getCell(SKILL.block).text,
    name: row.getCell(SKILL.name).text,
    weights: columns.weights.map((column) => weightAt(row, column)),
    sourceBlock: row.getCell(columns.sourceBlock).text,
    sourceName: row.getCell(columns.sourceName).text,
  };
}

function skillRow(row: ExcelJS.Row, number: number, columns: CatalogueColumns): ParsedSkill[] {
  const id = row.getCell(SKILL.id).text;
  if (!id.trim()) {
    if (hasInput(row, columns.inputs))
      throw new Error(`Компетенции и веса!A${number}: не заполнен ID навыка`);
    return [];
  }
  const isCorporate = row.getCell(columns.sourceBlock).text === CORPORATE_BLOCK;
  return [
    isCorporate ? corporateSkill(row, id, columns) : { id, skill: skillOf(row, id, columns) },
  ];
}

function employeeRow(row: ExcelJS.Row, number: number): Employee[] {
  const id = row.getCell(PERSON.id).text;
  if (!id.trim()) {
    if (hasInput(row, Object.values(PERSON)))
      throw new Error(`Сотрудники!A${number}: не заполнен ID сотрудника`);
    return [];
  }
  return [
    {
      id,
      name: row.getCell(PERSON.name).text,
      role: row.getCell(PERSON.role).text,
      currentLevel: canonicalLevel(row.getCell(PERSON.level).text),
    },
  ];
}

function assessmentOf(row: ExcelJS.Row, period: number): Assessment {
  return {
    period,
    employeeId: row.getCell(DETAIL.employee).text,
    skillId: row.getCell(DETAIL.skill).text,
    self: storedValue(row.getCell(DETAIL.self)) as number | null,
    lead: storedValue(row.getCell(DETAIL.lead)) as number | null,
    note: row.getCell(DETAIL.note).text,
    source: row.getCell(DETAIL.source).text,
  };
}

function checkExcludedRow(row: ExcelJS.Row): void {
  if (hasInput(row, EDITED))
    throw new Error(
      `Корпоративный навык содержит оценки, примечание или источник и не может быть исключён: ${row.getCell(DETAIL.skill).text}`,
    );
}

function filledRow(row: ExcelJS.Row, number: number): Assessment[] {
  const period = storedValue(row.getCell(DETAIL.period));
  if (!isBlank(period)) return [assessmentOf(row, period as number)];
  if (hasInput(row, [DETAIL.period, DETAIL.employee, DETAIL.skill, ...EDITED]))
    throw new Error(`Детальный!A${number}: не заполнен период оценки`);
  return [];
}

function detailRows(sheet: ExcelJS.Worksheet, excluded: ReadonlySet<string>): Assessment[] {
  return dataRows(sheet).flatMap(({ row, number }) => {
    if (!excluded.has(row.getCell(DETAIL.skill).text)) return filledRow(row, number);
    checkExcludedRow(row);
    return [];
  });
}

function emptyAssessment(period: number, employeeId: string, skillId: string): Assessment {
  return {
    period,
    employeeId,
    skillId,
    self: null,
    lead: null,
    note: "",
    source: "",
  };
}

// After the catalogue grows, new skills stay empty and do not turn into zero knowledge.
function missingAssessments(data: MatrixData): Assessment[] {
  const keys = new Set(data.assessments.map((row) => assessmentKey(row)));
  const periods = [...new Set(data.assessments.map((row) => row.period))];
  const all = periods.flatMap((period) =>
    data.employees.flatMap(({ id }) =>
      data.skills.map((skill) => emptyAssessment(period, id, skill.id)),
    ),
  );
  return all.filter((row) => !keys.has(assessmentKey(row)));
}

function readThresholds(workbook: ExcelJS.Workbook): number[] {
  return THRESHOLDS.rows.map(
    (row) =>
      storedValue(sheetOf(workbook, "Правила").getCell(row, THRESHOLDS.shareColumn)) as number,
  );
}

function readMatrix(workbook: ExcelJS.Workbook): MatrixData {
  const catalogueSheet = sheetOf(workbook, "Компетенции и веса");
  const columns = catalogueColumns(catalogueSheet);
  const catalogue = dataRows(catalogueSheet).flatMap(({ row, number }) =>
    skillRow(row, number, columns),
  );
  const employees = dataRows(sheetOf(workbook, "Сотрудники")).flatMap(({ row, number }) =>
    employeeRow(row, number),
  );
  const excluded = new Set(catalogue.filter(({ skill }) => !skill).map(({ id }) => id));
  const skills = catalogue.flatMap(({ skill }) => (skill ? [skill] : []));
  // The mark "no column" holds only while the column is empty: weights typed into it later count.
  const held =
    markRoleColumns(workbook, columns.roleColumns)?.map(
      (mark, role) => mark || hasRoleWeights(skills, role),
    ) ?? trimmedRoleColumns(columns.roleColumns, skills);
  // A book with every role column is the usual case and stays as it always was: no roleColumns.
  const roleColumns = held.every(Boolean) ? undefined : held;
  return {
    skills,
    employees,
    assessments: detailRows(sheetOf(workbook, "Детальный"), excluded),
    thresholds: readThresholds(workbook),
    ...(roleColumns !== undefined && { roleColumns }),
  };
}

export async function readUnifiedWorkbook(file: string): Promise<MatrixData> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  const data = readMatrix(workbook);
  data.assessments.push(...missingAssessments(data));
  validateMatrix(data, ROLES);
  return data;
}
