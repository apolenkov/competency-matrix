import path from "node:path";

import ExcelJS from "exceljs";

import type { Assessment, MatrixData } from "../logic/unified-model.ts";
import { validateMatrix } from "../logic/validate-matrix.ts";
import { ROLES } from "./catalog-files.ts";
import { checkFormContent } from "./form-checks.ts";
import {
  assessmentSnapshot,
  FIRST_NOTE_ROW,
  type FormKey,
  METADATA_CELLS,
  METADATA_SHEET,
  methodName,
} from "./form-snapshot.ts";
import { readUnifiedWorkbook } from "./unified-import.ts";
import { ensureNoLabelLines, LABEL_IN_NOTE } from "./web-notes.ts";
import { dataRows, sheetOf } from "./workbook/sheet-rows.ts";

interface IssuedForm {
  key: FormKey;
  file: string;
  workbook: ExcelJS.Workbook;
}

async function openForm(data: MatrixData, file: string): Promise<IssuedForm> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  const metadata = workbook.getWorksheet(METADATA_SHEET);
  if (!metadata) throw new Error(`Не персональная форма v7: ${file}`);
  const employeeId = metadata.getCell(METADATA_CELLS.employee).text;
  const period = Number(metadata.getCell(METADATA_CELLS.period).value);
  const kind = metadata.getCell(METADATA_CELLS.kind).text;
  if (kind !== "self" && kind !== "review") throw new Error(`Неизвестный метод формы: ${file}`);
  if (data.employees.every(({ id }) => id !== employeeId))
    throw new Error(`Неизвестный ID сотрудника: ${file}`);
  return { key: { employeeId, period, kind }, file, workbook };
}

// A form is accepted once, and only while the ratings it was issued with are unchanged.
function checkFresh(
  data: MatrixData,
  { key, file, workbook }: IssuedForm,
  seen: Set<string>,
): void {
  const id = JSON.stringify([key.employeeId, key.period, key.kind]);
  if (seen.has(id)) throw new Error(`Повторная форма сотрудника за период и метод: ${file}`);
  seen.add(id);
  const metadata = sheetOf(workbook, METADATA_SHEET);
  if (metadata.getCell(METADATA_CELLS.snapshot).text !== assessmentSnapshot(data, key))
    throw new Error(
      `Оценки сотрудника изменились после выдачи формы: ${file}. Выдайте актуальную форму.`,
    );
}

function sentNotes({ workbook }: IssuedForm): Map<string, string> {
  const metadata = sheetOf(workbook, METADATA_SHEET);
  const notes = new Map<string, string>();
  for (const { row, number } of dataRows(metadata))
    if (number >= FIRST_NOTE_ROW) notes.set(row.getCell(1).text, row.getCell(2).text);
  return notes;
}

interface Update {
  form: IssuedForm;
  sent: ReadonlyMap<string, string>;
}

// A person may keep the issued text in the cell and add their own below it: only what comes
// after the issued text is new, so a lead's line under «Self-assessment:» does not repeat it.
function addedBelow(issued: string, note: string): string {
  return issued !== "" && note.startsWith(`${issued}\n`) ? note.slice(issued.length + 1) : note;
}

function checkedAdded(added: string, { form }: Update, skillId: string): void {
  try {
    ensureNoLabelLines(added);
  } catch (error) {
    throw new Error(`${LABEL_IN_NOTE}: ${form.file}, навык ${skillId}`, { cause: error });
  }
}

// The previous comment stays; a changed note of the form is added to it once.
function mergedNote(current: Assessment, update: Assessment, source: Update): string {
  const { form, sent } = source;
  const issued = sent.get(update.skillId) ?? "";
  const isChanged = update.note !== issued && update.note.trim() !== "";
  if (!isChanged) return current.note;
  const added = addedBelow(issued, update.note);
  if (added.trim() === "") return current.note;
  checkedAdded(added, source, update.skillId);
  const entry = `${methodName(form.key.kind)}: ${added}`;
  const isKept = `\n${current.note}\n`.includes(`\n${entry}\n`);
  return isKept ? current.note : [current.note, entry].filter(Boolean).join("\n");
}

function findAssessment(data: MatrixData, key: FormKey, skillId: string): Assessment | undefined {
  return data.assessments.find(
    (row) =>
      row.employeeId === key.employeeId && row.period === key.period && row.skillId === skillId,
  );
}

function applyUpdate(merged: MatrixData, update: Assessment, source: Update): void {
  const { key, file } = source.form;
  const current = findAssessment(merged, key, update.skillId);
  if (!current) throw new Error(`Неизвестный ID навыка или период: ${file}`);
  const column = key.kind === "self" ? "self" : "lead";
  const rating = update[column] ?? current[column];
  const note = mergedNote(current, update, source);
  if (rating !== current[column] || note !== current.note)
    Object.assign(current, { [column]: rating, note, source: path.basename(file) });
}

export async function mergeEmployeeForms(data: MatrixData, files: string[]): Promise<MatrixData> {
  validateMatrix(data, ROLES);
  const merged = structuredClone(data);
  const seen = new Set<string>();
  for (const file of files) {
    const issued = await openForm(data, file);
    checkFresh(data, issued, seen);
    const form = await readUnifiedWorkbook(file);
    checkFormContent(data, form, issued);
    const source = { form: issued, sent: sentNotes(issued) };
    for (const update of form.assessments) applyUpdate(merged, update, source);
  }
  validateMatrix(merged, ROLES);
  return merged;
}
