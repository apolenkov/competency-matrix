import type ExcelJS from "exceljs";

import { required } from "../../logic/required.ts";
import {
  assessmentKey,
  type Competency,
  finalRating,
  type MatrixData,
} from "../../logic/unified-model.ts";
import { FIRST_DATA_ROW, HEADER_ROW, numbers, tableRows } from "./sheet-rows.ts";
import {
  formula,
  GREY,
  letter,
  markNewSkills,
  quote,
  ratingColors,
  solidFill,
  table,
  title,
  wrappedHeight,
} from "./style.ts";

const NAME_LINE_LENGTH = 53;
const FIRST_PERSON_COLUMN = 3;
const PERSON_WIDTH = 24;
const HEADER_HEIGHT = 78;
const LEGEND_HEIGHT = 48;
const LEGEND =
  "Итог навыка: минимум двух оценок; одна — предварительно. Жёлтые названия — новые навыки.\n0 — нет знаний · 1 — базовые · 2 — самостоятельное применение · 3 — глубокие";
const LABEL_COLUMNS = [
  { name: "Блок", width: 32 },
  { name: "Компетенция", width: 54 },
];

interface MapPeriod {
  data: MatrixData;
  period: number;
  ratings: ReadonlyMap<string, number | null>;
}

function periodRow(map: ExcelJS.Worksheet, period: number): void {
  map.unMergeCells("A2");
  Object.assign(map.getCell("A2"), { value: "Период оценки" });
  Object.assign(map.getCell("B2"), {
    value: period,
    dataValidation: {
      type: "list",
      formulae: ["Periods"],
      showErrorMessage: true,
    },
  });
}

function legend(map: ExcelJS.Worksheet, people: number): void {
  if (people === 0) return;
  map.mergeCells(2, FIRST_PERSON_COLUMN, 2, LABEL_COLUMNS.length + people);
  Object.assign(map.getCell("C2"), { value: LEGEND, alignment: { wrapText: true } });
  Object.assign(map.getRow(2), { height: LEGEND_HEIGHT });
}

interface MapCell {
  skill: Competency;
  employeeId: string;
  catalogueRow: number;
}

function ratingFormula(
  { period, ratings }: MapPeriod,
  { skill, employeeId, catalogueRow }: MapCell,
): ExcelJS.CellValue {
  const conditions = `Assessments[Период],$B$2,Assessments[ID сотрудника],${quote(employeeId)},Assessments[ID навыка],'Компетенции и веса'!A${catalogueRow}`;
  return formula(
    `IF(COUNTIFS(${conditions},Assessments[Контроль],"<>OK")>0,"Ошибка",IF(SUMIFS(Assessments[Оценка заполнена],${conditions})=0,"",SUMIFS(Assessments[Итоговая],${conditions})))`,
    ratings.get(assessmentKey({ period, employeeId, skillId: skill.id })) ?? "",
  );
}

function skillRow(source: MapPeriod, skill: Competency, index: number): ExcelJS.CellValue[] {
  const catalogueRow = index + FIRST_DATA_ROW;
  return [
    formula(`'Компетенции и веса'!B${catalogueRow}`, skill.block),
    formula(`'Компетенции и веса'!C${catalogueRow}`, skill.name),
    ...source.data.employees.map(({ id }) =>
      ratingFormula(source, { skill, employeeId: id, catalogueRow }),
    ),
  ];
}

function mapTable(map: ExcelJS.Worksheet, data: MatrixData, period: number): void {
  const ratings = new Map(data.assessments.map((row) => [assessmentKey(row), finalRating(row)]));
  const source = { data, period, ratings };
  const people = data.employees.map(({ name }) => ({
    name,
    width: PERSON_WIDTH,
  }));
  table(map, {
    name: "SkillMap",
    columns: [...LABEL_COLUMNS, ...people],
    rows: data.skills.map((skill, index) => skillRow(source, skill, index)),
  });
}

function styleRows(map: ExcelJS.Worksheet, data: MatrixData): void {
  const columns = numbers(FIRST_PERSON_COLUMN, LABEL_COLUMNS.length + data.employees.length);
  for (const [index, row] of tableRows(map).entries()) {
    const { name } = required(data.skills[index]);
    Object.assign(map.getRow(row), { height: wrappedHeight(name.length, NAME_LINE_LENGTH) });
    for (const column of columns) {
      const cell = map.getCell(row, column);
      cell.numFmt = "General";
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.fill = solidFill(GREY);
    }
  }
}

export function fillMap(map: ExcelJS.Worksheet, data: MatrixData, periods: number[]): void {
  const columns = LABEL_COLUMNS.length + data.employees.length;
  title(map, {
    text: "Карта навыков",
    help: "Жёлтым выделены добавленные компетенции. Серый — ещё не оценено; нулевые веса не влияют на баллы.",
    columns,
  });
  const period = required(periods.at(-1), "период");
  periodRow(map, period);
  legend(map, data.employees.length);
  mapTable(map, data, period);
  Object.assign(map.getRow(HEADER_ROW), { height: HEADER_HEIGHT });
  styleRows(map, data);
  ratingColors(map, `C${FIRST_DATA_ROW}:${letter(columns)}${map.rowCount}`);
  markNewSkills(map, 2, data.skills);
}
