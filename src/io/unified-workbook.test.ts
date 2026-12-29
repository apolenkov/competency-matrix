import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import ExcelJS from "exceljs";

import { required } from "../logic/required.ts";
import type { MatrixData } from "../logic/unified-model.ts";
import { demoMatrix } from "./catalog.ts";
import { readUnifiedWorkbook } from "./unified-import.ts";
import { createMatrixWorkbook } from "./unified-workbook.ts";
import { corporateSkill, rowOf, runScript, withDirectory } from "./workbook.fixtures.ts";
import { sheetOf } from "./workbook/sheet-rows.ts";

const MATRIX_SCRIPT = "src/entry/build-unified-matrix.ts";

async function loadBook(original: ExcelJS.Buffer): Promise<ExcelJS.Workbook> {
  type Bytes = Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0];
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(new Uint8Array(original) as unknown as Bytes);
  return book;
}

function withCorporateSkill(): MatrixData {
  const legacy = demoMatrix();
  legacy.skills.push(corporateSkill());
  const { period } = required(legacy.assessments[0]);
  for (const employee of legacy.employees)
    legacy.assessments.push({
      period,
      employeeId: employee.id,
      skillId: "corporate-1",
      self: null,
      lead: null,
      note: "",
      source: "",
    });
  return legacy;
}

// Puts one value into the corporate skill: a weight for column 0, a detail cell otherwise.
function fillCorporate(book: ExcelJS.Workbook, column: number, input: string | number): void {
  const catalogue = sheetOf(book, "Компетенции и веса");
  const catalogueRow = rowOf(catalogue, 1, "corporate-1");
  const skillId = catalogue.getCell(catalogueRow, 1).text;
  assert.ok(skillId);
  if (column === 0) {
    catalogue.getCell(catalogueRow, 4).value = input;
    return;
  }
  const detail = sheetOf(book, "Детальный");
  const row = rowOf(detail, 4, skillId);
  assert.ok(row);
  detail.getCell(row, column).value = input;
}

const FILLED = [
  [7, 0],
  [8, 1],
  [11, "Примечание"],
  [12, "Источник"],
  [0, 1],
] as const;

async function checkFilled(original: ExcelJS.Buffer, directory: string): Promise<string> {
  for (const [column, input] of FILLED) {
    const book = await loadBook(original);
    fillCorporate(book, column, input);
    const file = path.join(directory, `filled-${column}.xlsx`);
    await book.xlsx.writeFile(file);
    await assert.rejects(() => readUnifiedWorkbook(file), /Корпоративный навык/);
  }
  return path.join(directory, "filled-7.xlsx");
}

async function checkCliRejects(input: string, directory: string): Promise<void> {
  const inputBefore = await readFile(input);
  const output = path.join(directory, "result.xlsx");
  const cli = runScript(MATRIX_SCRIPT, ["--input", input, "--output", output]);
  assert.notEqual(cli.status, 0);
  assert.match(cli.stderr, /Корпоративный навык/);
  assert.deepEqual(await readFile(input), inputBefore);
  await assert.rejects(() => readFile(output), { code: "ENOENT" });
}

async function checkRenamedBlock(original: ExcelJS.Buffer, directory: string): Promise<void> {
  const renamed = await loadBook(original);
  const catalogue = sheetOf(renamed, "Компетенции и веса");
  catalogue.getCell("B5").value = "Корпоративные системы";
  const id = catalogue.getCell("A5").text;
  const file = path.join(directory, "renamed.xlsx");
  await renamed.xlsx.writeFile(file);
  const restored = await readUnifiedWorkbook(file);
  assert.ok(
    restored.skills.some((skill) => skill.id === id && skill.block === "Корпоративные системы"),
  );
  assert.equal(restored.skills.length, demoMatrix().skills.length);
}

test("исключение корпоративных навыков не теряет оценки, примечания, веса или переименованные блоки", async () => {
  const original = await createMatrixWorkbook(withCorporateSkill()).xlsx.writeBuffer();
  await withDirectory("corporate", async (directory) => {
    const rejected = await checkFilled(original, directory);
    await checkCliRejects(rejected, directory);
    await checkRenamedBlock(original, directory);
  });
});

function edited(): MatrixData {
  const data = demoMatrix();
  const skill = required(data.skills[0]);
  skill.block = "Переименованный блок";
  required(data.assessments[0]).self = 0;
  skill.weights[2] = required(skill.weights[2]) + 1;
  const donor = required(
    data.skills.find((other) => other.id !== skill.id && required(other.weights[2]) > 0),
  );
  donor.weights[2] = required(donor.weights[2]) - 1;
  data.thresholds[2] = 0.75;
  data.employees.push({
    id: "new-person",
    name: "Новый сотрудник",
    role: "Библиотекарь",
    currentLevel: "",
  });
  return data;
}

test("обновление из XLSX сохраняет ручные оценки, блоки, веса, пороги и нового сотрудника", async () => {
  await withDirectory("roundtrip", async (directory) => {
    const data = edited();
    const file = path.join(directory, "edited.xlsx");
    await createMatrixWorkbook(data).xlsx.writeFile(file);
    const refreshed = await readUnifiedWorkbook(file);
    assert.equal(refreshed.skills[0]?.block, "Переименованный блок");
    assert.equal(refreshed.skills[0].weights[2], data.skills[0]?.weights[2]);
    assert.equal(refreshed.assessments[0]?.self, 0);
    assert.equal(refreshed.thresholds[2], 0.75);
    const added = refreshed.assessments.filter((row) => row.employeeId === "new-person");
    assert.equal(added.length, data.skills.length);
    assert.ok(added.every((row) => row.self === null && row.lead === null));
  });
});

test("CLI отказывается перезаписывать существующий результат", async () => {
  await withDirectory("no-overwrite", async (directory) => {
    const output = path.join(directory, "existing.xlsx");
    await writeFile(output, "existing user data");
    const result = runScript(MATRIX_SCRIPT, ["--output", output]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /уже существует/);
    assert.equal(await readFile(output, "utf8"), "existing user data");
  });
});

type Workbook = ReturnType<typeof createMatrixWorkbook>;

interface AddedRow {
  sheet: string;
  table: string;
  values: (string | number | null)[];
}

function addRow(workbook: Workbook, { sheet, table, values }: AddedRow): void {
  const target = sheetOf(workbook, sheet).getTable(table);
  target.addRow(values);
  target.commit();
}

const MUTATIONS: ((workbook: Workbook) => void)[] = [
  (workbook) => {
    sheetOf(workbook, "Детальный").getCell("A5").value = null;
  },
  (workbook) => {
    const values = [null, "Языки", "Новый навык", 0, 0, 0, 0, 0, 0, "", ""];
    addRow(workbook, { sheet: "Компетенции и веса", table: "Competencies", values });
  },
  (workbook) => {
    const values = [null, "Новый сотрудник", "Библиотекарь", ""];
    addRow(workbook, { sheet: "Сотрудники", table: "Employees", values });
  },
  (workbook) => {
    sheetOf(workbook, "Детальный").getCell("G5").value = { formula: "1+2" };
  },
];

test("refresh отклоняет частично заполненные строки без периода или ID", async () => {
  await withDirectory("incomplete-row", async (directory) => {
    const data = demoMatrix();
    for (const [index, mutate] of MUTATIONS.entries()) {
      const workbook = createMatrixWorkbook(data);
      mutate(workbook);
      const file = path.join(directory, `incomplete-${index}.xlsx`);
      await workbook.xlsx.writeFile(file);
      await assert.rejects(() => readUnifiedWorkbook(file), /период|ID|пересчитана/);
    }
  });
});
