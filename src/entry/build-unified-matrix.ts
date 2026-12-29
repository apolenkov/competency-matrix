import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { demoMatrix } from "../io/catalog.ts";
import { mergeEmployeeForms } from "../io/merge-forms.ts";
import { isPresent, runCommand } from "../io/output.ts";
import { readUnifiedWorkbook } from "../io/unified-import.ts";
import { createMatrixWorkbook } from "../io/unified-workbook.ts";
import type { MatrixData } from "../logic/unified-model.ts";
import { readArguments } from "./arguments.ts";

const HELP =
  "pnpm build:matrix [--output новая.xlsx]\npnpm refresh:unified --input изменённая.xlsx --output обновлённая.xlsx\nСуществующий файл результата никогда не перезаписывается.";

async function dataFor(input: string | undefined, forms: string[]): Promise<MatrixData> {
  const data = input ? await readUnifiedWorkbook(path.resolve(input)) : demoMatrix();
  if (forms.length === 0) return data;
  if (!input) throw new Error("Для импорта форм укажите действующую книгу через --input.");
  return mergeEmployeeForms(data, forms);
}

async function save(output: string, data: MatrixData): Promise<void> {
  const workbook = createMatrixWorkbook(data);
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, new Uint8Array(await workbook.xlsx.writeBuffer()), {
    flag: "wx",
  });
  console.log(
    `Сохранено: ${output}\nСотрудников: ${data.employees.length}; навыков: ${data.skills.length}; строк детализации: ${data.assessments.length}.`,
  );
}

async function main(): Promise<void> {
  const {
    input,
    output: target = "exports/competency-matrix.xlsx",
    isHelp,
    repeated,
  } = readArguments("form");
  if (isHelp) {
    console.log(HELP);
    return;
  }
  const output = path.resolve(target);
  if (await isPresent(output))
    throw new Error(`Файл уже существует: ${output}. Укажите новое имя через --output.`);
  await save(output, await dataFor(input, repeated));
}

await runCommand(main);
