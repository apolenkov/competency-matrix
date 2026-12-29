// Drives the open workbook in Microsoft Excel through AppleScript.
import { execFileSync } from "node:child_process";
import path from "node:path";

const quoted = (text: string): string =>
  `"${text.replaceAll("\\", "\\\\").replaceAll('"', String.raw`\"`)}"`;

const range = (sheet: string, cell: string): string =>
  `range ${quoted(cell)} of worksheet ${quoted(sheet)} of w`;

export interface Excel {
  apple: (body: string) => string;
  value: (sheet: string, cell: string) => string;
  set: (sheet: string, cell: string, content: string | number) => string;
}

export function openExcel(file: string): Excel {
  const book = path.basename(file);
  const apple = (body: string): string =>
    execFileSync("osascript", ["-"], {
      input: `with timeout of 25 seconds\ntell application "Microsoft Excel"\nset w to workbook ${quoted(book)}\n${body}\nend tell\nend timeout`,
      encoding: "utf8",
      timeout: 30_000,
    }).trim();
  return {
    apple,
    value: (sheet, cell) => apple(`calculate full\nreturn value of ${range(sheet, cell)}`),
    set: (sheet, cell, content) => {
      const written = typeof content === "number" ? content : quoted(content);
      return apple(`set value of ${range(sheet, cell)} to ${written}\ncalculate full`);
    },
  };
}
