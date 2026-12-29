// Acceptance check of a built book in Microsoft Excel, started by hand:
// node src/entry/verify-excel.check.ts [book.xlsx]; the book must be open in Excel.
import { writeFile } from "node:fs/promises";
import path from "node:path";

import { readUnifiedWorkbook } from "../io/unified-import.ts";
import { openExcel } from "./excel-bridge.check.ts";
import {
  allMarks,
  brokenMark,
  emptyRole,
  leadZero,
  probeOf,
  renamedBlock,
  threshold,
  weights,
} from "./excel-edits.check.ts";
import { checkResults, checkRoleFilter } from "./excel-results.check.ts";

const SCENARIOS = [emptyRole, leadZero, threshold, weights, renamedBlock, allMarks, brokenMark];

const file = path.resolve(process.argv[2] ?? ".artifacts/v7/acceptance-probe.xlsx");
const data = await readUnifiedWorkbook(file);
const excel = openExcel(file);
const notes = [checkResults(excel, data)];
const probe = probeOf(excel, data);
for (const scenario of SCENARIOS) notes.push(scenario(probe));
notes.push(checkRoleFilter(excel, probe.base));
await writeFile(".artifacts/v7/native-verification.txt", `${notes.join("\n")}\n`);
console.log(notes.join("\n"));
