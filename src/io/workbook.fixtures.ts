import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";

import type ExcelJS from "exceljs";

import type { Competency } from "../logic/unified-model.ts";
import { dataRows } from "./workbook/sheet-rows.ts";

// An excluded corporate row that the current and a legacy workbook both keep.
export function corporateSkill(): Competency {
  return {
    id: "corporate-1",
    block: "Корпоративные системы",
    name: "Внутренний портал",
    sourceBlock: "Корп.системы",
    sourceName: "Внутренний портал",
    weights: [0, 0, 0, 0, 0, 0, 0],
  };
}

// The first table row whose cell in the column holds the text; 0 when there is none.
export function rowOf(sheet: ExcelJS.Worksheet, column: number, text: string): number {
  return dataRows(sheet).find(({ row }) => row.getCell(column).text === text)?.number ?? 0;
}

const REPOSITORY = path.resolve(import.meta.dirname, "../..");

// A temporary folder under .artifacts of the repository, removed after the run.
export async function withDirectory(
  prefix: string,
  run: (directory: string) => Promise<void>,
): Promise<void> {
  const parent = path.join(REPOSITORY, ".artifacts");
  await mkdir(parent, { recursive: true });
  const directory = await mkdtemp(path.join(parent, `${prefix}-`));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true });
  }
}

export function runScript(script: string, parameters: readonly string[]): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [path.resolve(REPOSITORY, script), ...parameters], {
    encoding: "utf8",
    cwd: REPOSITORY,
  });
}
