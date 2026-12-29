import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import type ExcelJS from "exceljs";
import JSZip from "jszip";

import { errorCode } from "./output.ts";

export interface NamedForm {
  // Path inside the output folder: folder of the method and file name.
  name: string;
  book: ExcelJS.Workbook;
}

async function createFolder(output: string): Promise<void> {
  try {
    await mkdir(path.dirname(output), { recursive: true });
    await mkdir(output);
  } catch (error) {
    if (errorCode(error) === "EEXIST")
      throw new Error(`Папка уже существует: ${output}. Укажите новое имя.`, {
        cause: error,
      });
    throw error;
  }
}

async function writeForm(output: string, form: NamedForm, archives: Map<string, JSZip>) {
  const bytes = new Uint8Array(await form.book.xlsx.writeBuffer());
  await writeFile(path.join(output, form.name), bytes, { flag: "wx" });
  const folder = path.dirname(form.name);
  const archive = archives.get(folder) ?? new JSZip();
  archives.set(folder, archive);
  archive.file(path.basename(form.name), bytes);
}

// Writes the forms into a new folder, with one archive for each method.
export async function writeForms(
  output: string,
  forms: readonly NamedForm[],
  folders: readonly string[],
): Promise<void> {
  await createFolder(output);
  for (const folder of folders) await mkdir(path.join(output, folder));
  const archives = new Map<string, JSZip>();
  for (const form of forms) await writeForm(output, form, archives);
  for (const [folder, archive] of archives) {
    const content = await archive.generateAsync({
      type: "uint8array",
      compression: "DEFLATE",
    });
    await writeFile(path.join(output, `${folder}.zip`), content, { flag: "wx" });
  }
}
