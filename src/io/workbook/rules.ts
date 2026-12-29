import type ExcelJS from "exceljs";

import { required } from "../../logic/required.ts";
import { LEVEL_NAMES, type MatrixData, MAX_RATING } from "../../logic/unified-model.ts";
import { numbers } from "./sheet-rows.ts";
import { COLORS, formula, solidFill, title } from "./style.ts";

const COLUMN_WIDTHS = [
  { width: 13 },
  { width: 37 },
  { width: 15 },
  { width: 4 },
  { width: 22 },
  { width: 16 },
  { width: 16 },
  { width: 16 },
];
// Rows of the two legend tables: one for each mark and each level.
const FIRST_LEGEND_ROW = 6;
const LEGEND_ROWS = numbers(FIRST_LEGEND_ROW, FIRST_LEGEND_ROW + MAX_RATING);
const SHARE_COLUMN = 3;
const THRESHOLD_COLUMN = 6;
const LEGEND_HEIGHT = 42;
const FIRST_INSTRUCTION_ROW = 13;
const INSTRUCTION_HEIGHT = 34;
const SHEET_COLUMNS = 8;
const MARKS = [
  "Знаний нет",
  "Базовые знания, нужна помощь",
  "Самостоятельное применение",
  "Глубокое владение, сложные задачи",
];
const INSTRUCTIONS = [
  "Баллы навыка = вес для роли × оценка / 3. Округляется только общая сумма до десятых.",
  "Для каждого навыка берётся минимум самооценки и лида. Одна заполненная оценка используется предварительно; ноль учитывается.",
  "Пустая ячейка — «не оценено». Ноль — «знаний нет». Максимум роли всегда 1000; рядом показывается покрытие.",
  "Если не все значимые навыки оценены, вместо грейда показывается «Неполная оценка». Пока нет обеих оценок каждого значимого навыка, результат предварительный.",
  "Пороги 40/70/85% — стартовое предложение для калибровки. Расчётный уровень не заменяет текущий грейд сотрудника.",
  "Веса редактируются на листе «Компетенции и веса». Перераспределяйте баллы так, чтобы сумма по каждой роли оставалась 1000.",
  "Исходные оценки 1,5 сохранены и помечены. Для нового ввода доступны целые оценки 0–3.",
  "Оценки меняются на листе «Детальный», текущая роль и уровень — на листе «Сотрудники». Формулы пересчитываются в Excel.",
  "Разница уровней: красный — текущий и расчётный уровни отличаются, зелёный — совпадают. Самооценка выше лида на том же навыке выделяется красным.",
  "На карте навыков выбирайте период и фильтруйте блоки. В сводке фильтруйте роль или сотрудника для компактного сравнения.",
];

function legendTables(rules: ExcelJS.Worksheet, data: MatrixData): void {
  rules.addTable({
    name: "RatingLegend",
    ref: "A5",
    headerRow: true,
    style: { theme: "TableStyleMedium2" },
    columns: ["Оценка", "Значение", "Доля веса"].map((name) => ({ name })),
    rows: MARKS.map((name, rating) => [rating, name, rating / MAX_RATING]),
  });
  rules.addTable({
    name: "GradeRules",
    ref: "E5",
    headerRow: true,
    style: { theme: "TableStyleMedium2" },
    columns: [{ name: "Уровень" }, { name: "Порог" }],
    rows: LEVEL_NAMES.map((name, index) => [name, data.thresholds[index]]),
  });
}

function thresholdCell(cell: ExcelJS.Cell): void {
  Object.assign(cell, {
    numFmt: "0%",
    font: { color: { argb: "FF1265B0" } },
    dataValidation: {
      type: "decimal",
      operator: "between",
      formulae: [0, 1],
      showErrorMessage: true,
      error: "Введите процент от 0% до 100%.",
    },
  });
}

function styleLegend(rules: ExcelJS.Worksheet): void {
  for (const [index, row] of LEGEND_ROWS.entries()) {
    Object.assign(rules.getCell(row, SHARE_COLUMN), { numFmt: "0.0%" });
    thresholdCell(rules.getCell(row, THRESHOLD_COLUMN));
    for (const column of numbers(1, SHARE_COLUMN))
      Object.assign(rules.getCell(row, column), { fill: solidFill(required(COLORS[index])) });
    Object.assign(rules.getRow(row), { height: LEGEND_HEIGHT });
  }
}

function instructions(rules: ExcelJS.Worksheet): void {
  for (const [index, text] of INSTRUCTIONS.entries()) {
    const row = FIRST_INSTRUCTION_ROW + index;
    rules.mergeCells(row, 1, row, SHEET_COLUMNS);
    Object.assign(rules.getCell(row, 1), {
      value: text,
      alignment: { wrapText: true, vertical: "middle" },
    });
    Object.assign(rules.getRow(row), { height: INSTRUCTION_HEIGHT });
  }
}

export function fillRules(rules: ExcelJS.Worksheet, data: MatrixData): void {
  title(rules, {
    text: "Матрица компетенций · правила",
    help: "Оценка навыка, его вес в роли и расчётный уровень сотрудника — три отдельных понятия.",
    columns: SHEET_COLUMNS,
  });
  Object.assign(rules, {
    columns: COLUMN_WIDTHS.map((column) => ({ ...column })),
  });
  legendTables(rules, data);
  styleLegend(rules);
  Object.assign(rules.getCell("E11"), { value: "Контроль порогов" });
  Object.assign(rules.getCell("F11"), {
    value: formula(
      'IF(AND(COUNT(F6:F9)=4,F6=0,F7>F6,F8>F7,F9>F8,F9<=1),"OK","Ошибка порогов")',
      "OK",
    ),
  });
  instructions(rules);
  Object.assign(rules, {
    views: [{ state: "normal", showGridLines: false, zoomScale: 100 }],
  });
}
