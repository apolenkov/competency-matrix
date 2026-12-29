import path from "node:path";

import { createEmployeeForm } from "../io/employee-forms.ts";
import type { FormKind } from "../io/form-snapshot.ts";
import { runCommand } from "../io/output.ts";
import { readUnifiedWorkbook } from "../io/unified-import.ts";
import { type NamedForm, writeForms } from "../io/write-forms.ts";
import type { Employee, MatrixData } from "../logic/unified-model.ts";
import { readArguments } from "./arguments.ts";

const HELP =
  "pnpm build:forms --input общая.xlsx --output новая-папка\nПрежние оценки сохраняются; существующая папка не перезаписывается.";
const SELF_FOLDER = "self-assessment";
const REVIEW_FOLDER = "tech-lead-review";
const UNSAFE_IN_FILE_NAME = /[\\/:*?"<>|]/g;

interface FormOptions {
  folder: string;
  prefix: string;
  kind: FormKind;
}

const SELF: FormOptions = {
  folder: SELF_FOLDER,
  prefix: "Самооценка",
  kind: "self",
};
const REVIEW: FormOptions = {
  folder: REVIEW_FOLDER,
  prefix: "Ревью",
  kind: "review",
};

function formOf(data: MatrixData, employee: Employee, options: FormOptions): NamedForm {
  const file = employee.name.replaceAll(UNSAFE_IN_FILE_NAME, "_");
  return {
    name: `${options.folder}/${options.prefix} - ${file}.xlsx`,
    book: createEmployeeForm(data, employee.id, options.kind),
  };
}

function reviewed(data: MatrixData, selector: string): Employee {
  const employee = data.employees.find(
    ({ id, name }) => id === selector || name.normalize("NFC") === selector.normalize("NFC"),
  );
  if (!employee) throw new Error(`Неизвестный сотрудник для review: ${selector}`);
  return employee;
}

function formsFor(data: MatrixData, review: readonly string[]): NamedForm[] {
  const forms = [
    ...data.employees.map((employee) => formOf(data, employee, SELF)),
    ...review.map((selector) => formOf(data, reviewed(data, selector), REVIEW)),
  ];
  if (new Set(forms.map(({ name }) => name)).size !== forms.length)
    throw new Error("Повторные формы или совпадающие имена файлов.");
  return forms;
}

async function main(): Promise<void> {
  const { input, output: target = "exports/forms", isHelp, repeated } = readArguments("review");
  if (isHelp) {
    console.log(HELP);
    return;
  }
  if (!input) throw new Error("Укажите действующую общую книгу через --input.");
  const data = await readUnifiedWorkbook(path.resolve(input));
  const output = path.resolve(target);

  const forms = formsFor(data, repeated);
  const folders = repeated.length > 0 ? [SELF_FOLDER, REVIEW_FOLDER] : [SELF_FOLDER];
  await writeForms(output, forms, folders);
  console.log(`Создано ${forms.length} персональных форм: ${output}`);
}

await runCommand(main);
