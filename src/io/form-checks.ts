import type ExcelJS from "exceljs";

import type { Competency, MatrixData } from "../logic/unified-model.ts";
import { type FormKey, methodNames } from "./form-snapshot.ts";
import { DETAIL } from "./workbook/columns.ts";
import { sheetOf, tableRows } from "./workbook/sheet-rows.ts";

const SKILL_FIELDS = ["name", "block", "sourceBlock", "sourceName"] as const;

interface Issued {
  key: FormKey;
  file: string;
  workbook: ExcelJS.Workbook;
}

function hasOwnRows(form: MatrixData, { employeeId, period }: FormKey): boolean {
  const [first] = form.employees;
  const isSingle = form.employees.length === 1 && first?.id === employeeId;
  return (
    isSingle &&
    form.assessments.every((row) => row.employeeId === employeeId && row.period === period)
  );
}

function isSameSkill(original: Competency | undefined, skill: Competency): boolean {
  if (!original) return false;
  const isSameWeights = JSON.stringify(original.weights) === JSON.stringify(skill.weights);
  return isSameWeights && SKILL_FIELDS.every((field) => original[field] === skill[field]);
}

function isSameCatalogue(data: MatrixData, form: MatrixData): boolean {
  const originals = new Map(data.skills.map((skill) => [skill.id, skill]));
  const isSameSize =
    JSON.stringify(form.thresholds) === JSON.stringify(data.thresholds) &&
    form.skills.length === data.skills.length;
  return isSameSize && form.skills.every((skill) => isSameSkill(originals.get(skill.id), skill));
}

function isSameMethod({ key, workbook }: Issued): boolean {
  const detail = sheetOf(workbook, "Детальный");
  return tableRows(detail).every((row) => {
    const skill = detail.getCell(row, DETAIL.skill).text;
    return !skill || methodNames(key.kind).includes(detail.getCell(row, DETAIL.method).text);
  });
}

// A form may change only ratings and notes of its own employee, period and method.
export function checkFormContent(data: MatrixData, form: MatrixData, issued: Issued): void {
  const { key, file } = issued;
  if (!hasOwnRows(form, key)) throw new Error(`В форме изменены ID или период: ${file}`);
  if (key.kind === "self" && form.assessments.some((row) => row.lead !== null))
    throw new Error(`Самооценка содержит оценку лида: ${file}`);
  if (!isSameCatalogue(data, form))
    throw new Error(`В форме изменены каталог, правила или веса: ${file}`);
  if (!isSameMethod(issued)) throw new Error(`В форме изменён метод оценки: ${file}`);
}
