import path from "node:path";

import type ExcelJS from "exceljs";

import { required } from "../logic/required.ts";
import {
  type Assessment,
  type Competency,
  type Employee,
  type MatrixData,
} from "../logic/unified-model.ts";
import { createEmployeeForm } from "./employee-forms.ts";
import type { FormKind } from "./form-snapshot.ts";
import { mergeEmployeeForms } from "./merge-forms.ts";
import { readUnifiedWorkbook } from "./unified-import.ts";
import { createMatrixWorkbook } from "./unified-workbook.ts";
import type { RatingRecord, WorkbookRecords } from "./web-records.ts";
import { rowOf } from "./workbook.fixtures.ts";
import { DETAIL } from "./workbook/columns.ts";
import { sheetOf } from "./workbook/sheet-rows.ts";

export const PERIOD = 202_609;
export const NEXT_PERIOD = 202_610;
export const RENAMED_SKILL = "sample-1";
const SKILL_ALPHA = "skill-alpha";
const SKILL_GAMMA = "skill-gamma";
const SKILL_DELTA = "skill-delta";

const THRESHOLD_JUNIOR = 0.4;
const THRESHOLD_MIDDLE = 0.7;
const THRESHOLD_SENIOR = 0.85;
const THRESHOLDS = [0, THRESHOLD_JUNIOR, THRESHOLD_MIDDLE, THRESHOLD_SENIOR];
const WEIGHT_100 = 100;
const WEIGHT_150 = 150;
const WEIGHT_200 = 200;
const WEIGHT_250 = 250;
const WEIGHT_300 = 300;
const WEIGHT_350 = 350;
const WEIGHT_400 = 400;
const HALF = 0.5;

const SKILL_FIXTURES: readonly Competency[] = [
  {
    id: "skill-alpha",
    block: "Поиск",
    name: "Поиск книги",
    sourceBlock: "Shelf",
    sourceName: "Find",
    weights: [WEIGHT_400, WEIGHT_300, WEIGHT_200, WEIGHT_100, WEIGHT_100, WEIGHT_150, WEIGHT_250],
  },
  {
    id: RENAMED_SKILL,
    block: "Выдача",
    name: "Заказ, выдача",
    sourceBlock: "Loans",
    sourceName: String.raw`Request \loan`,
    weights: [WEIGHT_300, WEIGHT_300, WEIGHT_300, WEIGHT_400, WEIGHT_200, WEIGHT_350, WEIGHT_250],
  },
  {
    id: "skill-gamma",
    block: "Возврат",
    name: "Проверка срока",
    sourceBlock: "Возврат",
    sourceName: "Проверка срока",
    weights: [WEIGHT_200, WEIGHT_300, WEIGHT_300, WEIGHT_300, WEIGHT_300, WEIGHT_250, WEIGHT_250],
  },
  {
    id: "skill-delta",
    block: "Переплёт",
    name: "Cover",
    sourceBlock: "Tools",
    sourceName: "Cover (Binding)",
    weights: [WEIGHT_100, WEIGHT_100, WEIGHT_200, WEIGHT_200, WEIGHT_400, WEIGHT_250, WEIGHT_250],
  },
];

const OVERRIDES: Readonly<Record<string, Partial<Assessment>>> = {
  "E-101:skill-alpha": {},
  [`E-101:${RENAMED_SKILL}`]: { self: 0 },
  "E-101:skill-gamma": { self: 1.5 },
  "E-101:skill-delta": { self: 2, lead: 1 },
  "E-102:skill-alpha": { self: 2, lead: 1 },
  [`E-102:${RENAMED_SKILL}`]: { lead: 2 },
  "E-102:skill-gamma": { self: 1 },
  "E-102:skill-delta": {},
  "E-103:skill-alpha": { self: 3, lead: 1 },
  [`E-103:${RENAMED_SKILL}`]: { self: 1, lead: 2 },
  "E-103:skill-gamma": { self: 2 },
  "E-103:skill-delta": { self: 0, lead: 0 },
  "E-104:skill-alpha": {},
  [`E-104:${RENAMED_SKILL}`]: { self: 3 },
  "E-104:skill-gamma": { self: 1, lead: 2 },
  "E-104:skill-delta": {},
  "E-105:skill-alpha": { self: 1, lead: 1 },
  [`E-105:${RENAMED_SKILL}`]: { lead: 0 },
  "E-105:skill-gamma": { self: 2, lead: 2 },
  "E-105:skill-delta": { self: 1, lead: 3 },
};

function skillList(): Competency[] {
  return SKILL_FIXTURES.map((skill) => ({ ...skill, weights: [...skill.weights] }));
}

function employeeList(): Employee[] {
  return [
    { id: "E-101", name: "Иванова Анна", role: "Каталогизатор", currentLevel: "Middle" },
    { id: "E-102", name: "Петров Борис", role: "Библиотекарь", currentLevel: "Junior" },
    { id: "E-103", name: "Сидорова Вера", role: "Архивист", currentLevel: "" },
    {
      id: "E-104",
      name: "Иванов Сергей",
      role: "Библиограф",
      currentLevel: "Senior",
    },
    {
      id: "E-105",
      name: "Иванов Сергей",
      role: "Реставратор",
      currentLevel: "Senior+",
    },
  ];
}

function rowFor(employeeId: string, skillId: string): Assessment {
  const override = OVERRIDES[`${employeeId}:${skillId}`] ?? {};
  return {
    period: PERIOD,
    employeeId,
    skillId,
    self: null,
    lead: null,
    note: "",
    source: "",
    ...override,
  };
}

export function matrixFixture(): MatrixData {
  const skills = skillList();
  const employees = employeeList();
  const assessments = employees.flatMap(({ id }) =>
    skills.map(({ id: skillId }) => rowFor(id, skillId)),
  );
  return { skills, employees, assessments, thresholds: [...THRESHOLDS] };
}

export function assessmentIn(data: MatrixData, employeeId: string, skillId: string): Assessment {
  return required(
    data.assessments.find((row) => row.employeeId === employeeId && row.skillId === skillId),
  );
}

export async function readBookOf(data: MatrixData, file: string): Promise<MatrixData> {
  await createMatrixWorkbook(data).xlsx.writeFile(file);
  return readUnifiedWorkbook(file);
}

export function ratingKeyOf(side: string, personBookId: string, skillId: string): string {
  return JSON.stringify([side, personBookId, skillId]);
}

export function ratingMap(ratings: readonly RatingRecord[]): Map<string, RatingRecord> {
  return new Map(ratings.map((row) => [ratingKeyOf(row.side, row.personBookId, row.skillId), row]));
}

export function ratingsFor(
  records: WorkbookRecords,
  personBookId: string,
  skillId: string,
): RatingRecord[] {
  return records.ratings.filter(
    (row) => row.personBookId === personBookId && row.skillId === skillId,
  );
}

export function twoPeriodMatrix(): MatrixData {
  const data = matrixFixture();
  const extra = data.assessments.map((row) => ({
    ...row,
    period: NEXT_PERIOD,
    self: row.self === null ? null : Math.max(0, row.self - HALF),
    note: row.note === "" ? "" : `Октябрь: ${row.note}`,
  }));
  data.assessments.push(...extra);
  return data;
}

export interface NoteEdit {
  readonly employeeId: string;
  readonly kind: FormKind;
  readonly skillId: string;
  readonly note: string;
}

interface NoteGroup {
  readonly employeeId: string;
  readonly kind: FormKind;
  readonly edits: NoteEdit[];
}

function groupNoteEdits(edits: readonly NoteEdit[]): NoteGroup[] {
  const groups = new Map<string, NoteGroup>();
  for (const edit of edits) {
    const key = JSON.stringify([edit.employeeId, edit.kind]);
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, { employeeId: edit.employeeId, kind: edit.kind, edits: [edit] });
    } else {
      group.edits.push(edit);
    }
  }
  return [...groups].map(([, group]) => group);
}

function noteForm(data: MatrixData, { employeeId, kind, edits }: NoteGroup): ExcelJS.Workbook {
  const form = createEmployeeForm(data, employeeId, kind);
  const detail = sheetOf(form, "Детальный");
  for (const { skillId, note } of edits) {
    const row = rowOf(detail, DETAIL.skill, skillId);
    detail.getCell(row, DETAIL.note).value = note;
  }
  return form;
}

export async function applyNoteEdits(
  data: MatrixData,
  edits: readonly NoteEdit[],
  directory: string,
): Promise<MatrixData> {
  const files: string[] = [];
  for (const [index, group] of groupNoteEdits(edits).entries()) {
    const file = path.join(directory, `notes-${index}.xlsx`);
    await noteForm(data, group).xlsx.writeFile(file);
    files.push(file);
  }
  return mergeEmployeeForms(data, files);
}

const NOTE_EDITS: readonly NoteEdit[] = [
  {
    employeeId: "E-101",
    kind: "review",
    skillId: SKILL_GAMMA,
    note: "Не могу оценить: нет данных",
  },
  { employeeId: "E-102", kind: "self", skillId: SKILL_ALPHA, note: "Пример из работы" },
  {
    employeeId: "E-102",
    kind: "self",
    skillId: SKILL_GAMMA,
    note: "Не могу оценить: нет опыта",
  },
  { employeeId: "E-102", kind: "self", skillId: SKILL_DELTA, note: "в боёвке не применяла" },
  { employeeId: "E-102", kind: "review", skillId: RENAMED_SKILL, note: "Отзыв лида" },
  { employeeId: "E-103", kind: "self", skillId: SKILL_ALPHA, note: "только с префиксом" },
  { employeeId: "E-103", kind: "self", skillId: RENAMED_SKILL, note: "пример" },
  {
    employeeId: "E-103",
    kind: "self",
    skillId: SKILL_GAMMA,
    note: "Не могу оценить: не было задач",
  },
  { employeeId: "E-103", kind: "self", skillId: SKILL_DELTA, note: "Ноль с обеих сторон" },
  { employeeId: "E-103", kind: "review", skillId: RENAMED_SKILL, note: "замечание" },
  {
    employeeId: "E-104",
    kind: "self",
    skillId: RENAMED_SKILL,
    note: "Первая строка\nВторая строка",
  },
  {
    employeeId: "E-104",
    kind: "review",
    skillId: SKILL_GAMMA,
    note: "Не могу оценить: это не пустая ячейка",
  },
  {
    employeeId: "E-105",
    kind: "self",
    skillId: SKILL_ALPHA,
    note: "Одинаковое ФИО не смешивается",
  },
  { employeeId: "E-105", kind: "review", skillId: SKILL_DELTA, note: "только лид" },
];

export function notedMatrixFixture(directory: string): Promise<MatrixData> {
  return applyNoteEdits(matrixFixture(), NOTE_EDITS, directory);
}

export function matrixWithoutRole(): MatrixData {
  const data = matrixFixture();
  data.employees.push({ id: "E-106", name: "Тайная Нина", role: "", currentLevel: "" });
  data.assessments.push(...data.skills.map(({ id }) => rowFor("E-106", id)));
  return data;
}
