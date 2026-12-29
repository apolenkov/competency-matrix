import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import type ExcelJS from "exceljs";

import { required } from "../logic/required.ts";
import { type Assessment, type MatrixData, skillOrigin } from "../logic/unified-model.ts";
import { demoMatrix } from "./catalog.ts";
import { createEmployeeForm } from "./employee-forms.ts";
import { mergeEmployeeForms } from "./merge-forms.ts";
import { readUnifiedWorkbook } from "./unified-import.ts";
import { createMatrixWorkbook } from "./unified-workbook.ts";
import { rowOf, runScript, withDirectory } from "./workbook.fixtures.ts";
import { DETAIL } from "./workbook/columns.ts";
import { dataRows, sheetOf, tableRows } from "./workbook/sheet-rows.ts";

const YELLOW = "FFFFE8A3";
const ratings = (data: MatrixData) => data.assessments.map((a) => [a.self, a.lead]);
const assessmentOf = (data: MatrixData, isMatch: (row: Assessment) => boolean) =>
  required(data.assessments.find((row) => isMatch(row)));

test("повторный импорт только примечания не дублирует комментарий и не меняет оценки", async () => {
  const data = demoMatrix();
  const employee = required(data.employees[0]);
  assessmentOf(data, (a) => a.employeeId === employee.id).note = "Прежний комментарий";
  const form = createEmployeeForm(data, employee.id);
  sheetOf(form, "Детальный").getCell("K5").value = "Уточнение\nВторая строка";
  await withDirectory("notes", async (directory) => {
    const file = path.join(directory, "note-only.xlsx");
    await form.xlsx.writeFile(file);
    const once = await mergeEmployeeForms(data, [file]);
    assert.equal(
      once.assessments[0]?.note,
      "Прежний комментарий\nСамооценка: Уточнение\nВторая строка",
    );
    assert.deepEqual(ratings(once), ratings(data));
    assert.deepEqual(await mergeEmployeeForms(once, [file]), once);
  });
});

test("анкета лида, выпущенная до переименования роли, сливается как новая", async () => {
  const data = demoMatrix();
  const employee = required(data.employees[1]);
  const form = createEmployeeForm(data, employee.id, "review");
  const detail = sheetOf(form, "Детальный");
  // The sheet an older export wrote: every row carries the method text of its day.
  for (const row of tableRows(detail)) detail.getCell(row, DETAIL.method).value = "Оценка техлида";
  const skill = required(data.skills.find((s) => s.id === "demo-03"));
  const before = assessmentOf(data, (a) => a.employeeId === employee.id && a.skillId === skill.id);
  assert.equal(before.lead, null);
  detail.getCell(rowOf(detail, 4, skill.id), DETAIL.lead).value = 2;
  await withDirectory("old-method", async (directory) => {
    const file = path.join(directory, "old-method.xlsx");
    await form.xlsx.writeFile(file);
    const merged = await mergeEmployeeForms(data, [file]);
    assert.equal(
      assessmentOf(merged, (a) => a.employeeId === employee.id && a.skillId === skill.id).lead,
      2,
    );
  });
});

async function checkLoadedForm(data: MatrixData, file: string): Promise<void> {
  const loaded = await readUnifiedWorkbook(file);
  assert.deepEqual(loaded.employees, [data.employees[1]]);
  assert.equal(
    loaded.assessments.filter((a) => a.self !== null).length,
    data.assessments.filter((a) => a.employeeId === loaded.employees[0]?.id && a.self !== null)
      .length + 1,
  );
  assert.equal(loaded.assessments.filter((a) => a.lead !== null).length, 0);
}

async function checkMerged(data: MatrixData, file: string, skillId: string): Promise<void> {
  const employee = required(data.employees[1]);
  const merged = await mergeEmployeeForms(data, [file]);
  const added = assessmentOf(merged, (a) => a.employeeId === employee.id && a.skillId === skillId);
  assert.equal(added.self, 0);
  assert.deepEqual(
    merged.assessments.filter((a) => a.employeeId !== employee.id),
    data.assessments.filter((a) => a.employeeId !== employee.id),
  );
  assert.deepEqual(merged.skills, data.skills);
  assert.deepEqual(merged.thresholds, data.thresholds);
}

async function checkRejected(data: MatrixData, file: string, directory: string): Promise<void> {
  const employee = required(data.employees[1]);
  await assert.rejects(() => mergeEmployeeForms(data, [file, file]), /повтор|конфликт/i);
  const changed = structuredClone(data);
  assessmentOf(changed, (a) => a.employeeId === employee.id && a.self !== null).self = 0;
  await assert.rejects(() => mergeEmployeeForms(changed, [file]), /изменились|актуальную/i);
  const corrupt = createEmployeeForm(data, employee.id);
  sheetOf(corrupt, "Сотрудники").getCell("A5").value = "unknown-person";
  const bad = path.join(directory, "unknown.xlsx");
  await corrupt.xlsx.writeFile(bad);
  await assert.rejects(() => mergeEmployeeForms(data, [bad]), /ID|неизвестн/i);
}

test("персональная форма сохраняет оценки и возвращает новый навык по ID без изменения других людей", async () => {
  const data = demoMatrix();
  const skill = required(data.skills.find((s) => s.id === "demo-03"));
  const employee = required(data.employees[1]);
  const blank = assessmentOf(data, (a) => a.employeeId === employee.id && a.skillId === skill.id);
  blank.self = null;
  const form = createEmployeeForm(data, employee.id);
  const detail = sheetOf(form, "Детальный");
  const row = rowOf(detail, 4, skill.id);
  assert.ok(row >= 5);
  assert.equal(detail.getCell(row, 7).value, null);
  detail.getCell(row, 7).value = 0;
  await withDirectory("edit", async (directory) => {
    const file = path.join(directory, "employee.xlsx");
    await form.xlsx.writeFile(file);
    await checkLoadedForm(data, file);
    await checkMerged(data, file, skill.id);
    await checkRejected(data, file, directory);
  });
});

function checkOrigins(data: MatrixData): void {
  const counts: Record<string, number> = {};
  for (const skill of data.skills)
    counts[skillOrigin(skill)] = (counts[skillOrigin(skill)] ?? 0) + 1;
  assert.deepEqual(new Set(Object.keys(counts)), new Set(["Из исходной анкеты", "Новый навык"]));
}

function isYellow(cell: ExcelJS.Cell): boolean {
  const { fill } = cell.style;
  return fill?.type === "pattern" && fill.fgColor?.argb === YELLOW;
}

function checkYellow(workbook: ExcelJS.Workbook, name: string, column: number): void {
  const sheet = sheetOf(workbook, name);
  const yellow = dataRows(sheet).filter(({ number }) => isYellow(sheet.getCell(number, column)));
  assert.equal(
    yellow.length,
    demoMatrix().skills.filter((skill) => skillOrigin(skill) === "Новый навык").length,
  );
}

function checkHeader(sheet: ExcelJS.Worksheet): void {
  const visible: string[] = [];
  sheet.getRow(4).eachCell((cell, column) => {
    if (!sheet.getColumn(column).hidden) visible.push(cell.text);
  });
  const removed = new Set([
    "Происхождение навыка",
    "Контроль",
    "Статус заполнения",
    "Лид − самооценка",
    "Метод оценки",
  ]);
  assert.ok(visible.every((text) => !removed.has(text)));
}

test("новые компетенции выделены жёлтым, корпоративные продукты исключены, лишние колонки скрыты", async () => {
  const data = demoMatrix();
  const workbook = createMatrixWorkbook(data);
  assert.equal(data.skills.length, dataRows(sheetOf(workbook, "Компетенции и веса")).length);
  assert.ok(data.skills.every((skill) => skill.block !== "Корпоративные системы"));
  checkOrigins(data);
  checkYellow(workbook, "Карта навыков", 2);
  checkYellow(workbook, "Компетенции и веса", 3);
  const sheets = ["Карта навыков", "Компетенции и веса", "Детальный"];
  for (const name of sheets) checkHeader(sheetOf(workbook, name));
  const rows = dataRows(sheetOf(workbook, "Детальный"));
  for (const { row } of rows) assert.equal(row.getCell(10).text, "Самооценка и оценка лида");
  await withDirectory("map", async (directory) => {
    const file = path.join(directory, "matrix.xlsx");
    await workbook.xlsx.writeFile(file);
    assert.deepEqual(await readUnifiedWorkbook(file), data);
  });
});

test("генератор персональных форм отказывается перезаписывать существующую папку", async () => {
  await withDirectory("existing", async (directory) => {
    const input = path.join(directory, "matrix.xlsx");
    await createMatrixWorkbook(demoMatrix()).xlsx.writeFile(input);
    await writeFile(path.join(directory, "keep.txt"), "owner data");
    const result = runScript("src/entry/build-employee-forms.ts", [
      "--input",
      input,
      "--output",
      directory,
    ]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /уже существует/);
    assert.equal(await readFile(path.join(directory, "keep.txt"), "utf8"), "owner data");
  });
});

function checkFormChrome(form: ExcelJS.Workbook): void {
  assert.equal(sheetOf(form, "Детальный").getColumn(10).hidden, true);
  const rules = sheetOf(form, "Правила");
  assert.equal(rules.getColumn(5).hidden, true);
  assert.equal(rules.getColumn(6).hidden, true);
  assert.equal(rules.getCell("A1").text, "Правила заполнения анкеты");
  assert.ok(rules.getCell("A2").text.includes("Заполняйте"));
}

function cellTexts(workbook: ExcelJS.Workbook): string[] {
  const texts: string[] = [];
  for (const sheet of workbook.worksheets)
    sheet.eachRow((row) => {
      row.eachCell((cell) => {
        texts.push(cell.text);
      });
    });
  return texts;
}

interface Lanes {
  data: MatrixData;
  self: ExcelJS.Workbook;
  review: ExcelJS.Workbook;
  first: Assessment;
  row: number;
}

async function checkLanes(
  { data, self, review, first, row }: Lanes,
  directory: string,
): Promise<void> {
  const selfFile = path.join(directory, "self.xlsx");
  const reviewFile = path.join(directory, "review.xlsx");
  await self.xlsx.writeFile(selfFile);
  await review.xlsx.writeFile(reviewFile);
  const redacted = await readUnifiedWorkbook(selfFile);
  assert.ok(redacted.assessments.every((a) => a.lead === null));
  const texts = cellTexts(self);
  for (const text of texts) assert.ok(!text.includes("PRIVATE_LEAD_COMMENT"));
  const merged = await mergeEmployeeForms(data, [selfFile, reviewFile]);
  const result = assessmentOf(
    merged,
    (a) => a.employeeId === first.employeeId && a.skillId === first.skillId,
  );
  assert.equal(result.self, 1);
  assert.equal(sheetOf(self, "Детальный").getCell(row, 10).text, "Самооценка");
  assert.equal(sheetOf(review, "Детальный").getCell(row, 10).text, "Оценка лида");
  assert.equal(result.lead, 2);
  assert.ok(result.note.includes("PRIVATE_LEAD_COMMENT"));
}

async function checkRenamed(
  data: MatrixData,
  employeeId: string,
  directory: string,
): Promise<void> {
  const renamed = createEmployeeForm(data, employeeId, "self");
  sheetOf(renamed, "Компетенции и веса").getCell("C5").value = "Другой навык";
  const bad = path.join(directory, "renamed.xlsx");
  await renamed.xlsx.writeFile(bad);
  await assert.rejects(() => mergeEmployeeForms(data, [bad]), /каталог/i);
}

test("самооценка не раскрывает лида даже в скрытых данных, а review изменяет только оценку лида", async () => {
  const data = demoMatrix();
  const { id } = required(data.employees[0]);
  const first = assessmentOf(data, (a) => a.employeeId === id && a.self !== null);
  first.note = "PRIVATE_LEAD_COMMENT";
  const self = createEmployeeForm(data, id, "self");
  const review = createEmployeeForm(data, id, "review");
  for (const form of [self, review]) checkFormChrome(form);
  await withDirectory("lanes", async (directory) => {
    const row = rowOf(sheetOf(self, "Детальный"), 4, first.skillId);
    sheetOf(self, "Детальный").getCell(row, 7).value = 1;
    sheetOf(review, "Детальный").getCell(row, 8).value = 2;
    await checkLanes({ data, self, review, first, row }, directory);
    await checkRenamed(data, id, directory);
  });
});
