import type ExcelJS from "exceljs";

import { required } from "../logic/required.ts";
import type { Assessment, Employee, MatrixData } from "../logic/unified-model.ts";
import { validateMatrix } from "../logic/validate-matrix.ts";
import { ROLES } from "./catalog-files.ts";
import {
  assessmentSnapshot,
  FIRST_NOTE_ROW,
  type FormKey,
  type FormKind,
  METADATA_CELLS,
  METADATA_SHEET,
  methodName,
} from "./form-snapshot.ts";
import { createMatrixWorkbook } from "./unified-workbook.ts";
import { DETAIL, THRESHOLDS } from "./workbook/columns.ts";
import { numbers, sheetOf, tableRows } from "./workbook/sheet-rows.ts";

const VISIBLE_SHEETS = new Set(["Детальный", "Правила"]);
const HELP_HEIGHT = 64;
// Period, name and total rating; a self-assessment hides the lead column too.
const REVIEW_HIDDEN = [DETAIL.period, DETAIL.fullName, DETAIL.total];
const SELF_HIDDEN = [...REVIEW_HIDDEN, DETAIL.lead];
const WIDTHS = [
  { column: 5, width: 28 },
  { column: 6, width: 48 },
  { column: 11, width: 32 },
];
const HIDDEN_RULE_COLUMNS = [THRESHOLDS.levelColumn, THRESHOLDS.shareColumn];
const FIRST_INSTRUCTION_ROW = 13;
const VIEW = {
  x: 0,
  y: 0,
  width: 24_000,
  height: 13_500,
  firstSheet: 0,
  activeTab: 3,
  visibility: "visible" as const,
};

function selfNote({ self }: Assessment): string {
  const isFraction = self !== null && !Number.isSafeInteger(self);
  return isFraction ? "Дробная исходная самооценка сохранена." : "";
}

// A self-assessment carries nothing of the lead: no rating, no note and no source.
function formRow(row: Assessment, kind: FormKind): Assessment {
  return kind === "review" ? { ...row } : { ...row, lead: null, note: selfNote(row), source: "" };
}

function personalData(data: MatrixData, employee: Employee, key: FormKey): MatrixData {
  const assessments = data.assessments
    .filter((row) => row.employeeId === key.employeeId && row.period === key.period)
    .map((row) => formRow(row, key.kind));
  return { ...data, employees: [employee], assessments };
}

function detailHelp(kind: FormKind): string {
  const kept = kind === "self" ? "самооценки" : "оценки лида";
  const waiting = kind === "review" ? " Жёлтые ячейки лида ждут ревью." : "";
  return `Прежние ${kept} сохранены. Заполняйте только «${methodName(kind)}» и примечание. Жёлтым выделены добавленные компетенции.${waiting} Оценки 0–3; пусто — не заполнено.`;
}

function prepareDetail(workbook: ExcelJS.Workbook, employee: Employee, kind: FormKind): void {
  const detail = sheetOf(workbook, "Детальный");
  detail.getCell("A1").value = `${employee.name} · ${methodName(kind).toLocaleLowerCase()}`;
  detail.getCell("A2").value = detailHelp(kind);
  detail.getRow(2).height = HELP_HEIGHT;
  const hidden = kind === "self" ? SELF_HIDDEN : REVIEW_HIDDEN;
  for (const column of hidden) detail.getColumn(column).hidden = true;
  for (const { column, width } of WIDTHS) detail.getColumn(column).width = width;
  for (const row of tableRows(detail)) detail.getCell(row, DETAIL.method).value = methodName(kind);
}

function instructionsFor(kind: FormKind): string[] {
  const review =
    "Жёлтая ячейка лида рядом с самооценкой означает навык без ревью. Заполните свою оценку, включая явный 0.";
  return [
    `Изменяйте только «${methodName(kind)}» и примечание. Прежние оценки сохранены, новые навыки оставлены пустыми.`,
    "Новые оценки — целые 0–3. Пустая ячейка означает отсутствие оценки; 0 означает отсутствие знаний.",
    "Дробная исходная оценка 1,5 сохранена. Её не нужно исправлять только ради нового формата.",
    "Жёлтым выделены добавленные компетенции.",
    ...(kind === "review" ? [review] : []),
    "Сохраните заполненную анкету и верните координатору. ID, период, каталог, веса и пороги не меняйте.",
  ];
}

function prepareRules(workbook: ExcelJS.Workbook, kind: FormKind): void {
  const rules = sheetOf(workbook, "Правила");
  rules.getCell("A1").value = "Правила заполнения анкеты";
  rules.getCell("A2").value =
    `Заполняйте «${methodName(kind)}» и примечание на листе «Детальный». Справочники и настройки расчёта в анкете не меняются.`;
  for (const column of HIDDEN_RULE_COLUMNS) rules.getColumn(column).hidden = true;
  const instructions = instructionsFor(kind);
  const filled: number[] = [];
  rules.eachRow((_, number) => {
    if (number >= FIRST_INSTRUCTION_ROW) filled.push(number);
  });
  for (const number of filled)
    rules.getCell(number, 1).value = instructions[number - FIRST_INSTRUCTION_ROW] ?? "";
}

function addMetadata(workbook: ExcelJS.Workbook, data: MatrixData, key: FormKey): void {
  const metadata = workbook.addWorksheet(METADATA_SHEET, {
    state: "veryHidden",
  });
  metadata.getCell(METADATA_CELLS.employee).value = key.employeeId;
  metadata.getCell(METADATA_CELLS.period).value = key.period;
  metadata.getCell(METADATA_CELLS.snapshot).value = assessmentSnapshot(data, key);
  metadata.getCell(METADATA_CELLS.kind).value = key.kind;
}

function addSentNotes(workbook: ExcelJS.Workbook, rows: readonly Assessment[]): void {
  const metadata = sheetOf(workbook, METADATA_SHEET);
  const offsets = numbers(0, rows.length - 1);
  for (const number of offsets) {
    const row = required(rows[number]);
    metadata.getCell(number + FIRST_NOTE_ROW, 1).value = row.skillId;
    metadata.getCell(number + FIRST_NOTE_ROW, 2).value = row.note;
  }
}

export function createEmployeeForm(
  data: MatrixData,
  employeeId: string,
  kind: FormKind = "self",
): ExcelJS.Workbook {
  validateMatrix(data, ROLES);
  const employee = data.employees.find(({ id }) => id === employeeId);
  if (!employee) throw new Error(`Неизвестный ID сотрудника: ${employeeId}`);
  const period = Math.max(...data.assessments.map((row) => row.period));
  const key = { employeeId, period, kind };
  const personal = personalData(data, employee, key);
  const workbook = createMatrixWorkbook(personal);
  for (const sheet of workbook.worksheets)
    if (!VISIBLE_SHEETS.has(sheet.name)) sheet.state = "veryHidden";
  prepareDetail(workbook, employee, kind);
  prepareRules(workbook, kind);
  workbook.views = [{ ...VIEW }];
  addMetadata(workbook, data, key);
  addSentNotes(workbook, personal.assessments);
  return workbook;
}
