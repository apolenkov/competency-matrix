// Edits in the open book: every scenario restores what it changed.
import assert from "node:assert/strict";

import { numbers } from "../io/workbook/sheet-rows.ts";
import { evaluateRole } from "../logic/evaluate-role.ts";
import { required } from "../logic/required.ts";
import type { Assessment, Competency, Employee, MatrixData } from "../logic/unified-model.ts";
import type { Excel } from "./excel-bridge.check.ts";

export interface Probe {
  excel: Excel;
  data: MatrixData;
  employee: Employee;
  base: number;
  basic: Competency;
  assessment: Assessment;
  detailRow: number;
  catalogueRow: number;
}

const weight = (skill: Competency) => required(skill.weights[2]);

export function probeOf(excel: Excel, data: MatrixData): Probe {
  const employee = required(data.employees[0]);
  const query = { period: 202_609, employeeId: employee.id, role: 2 };
  const basic = required(
    data.skills.find(
      (skill) =>
        weight(skill) > 0 &&
        data.assessments.some(
          (row) =>
            row.employeeId === employee.id &&
            row.skillId === skill.id &&
            row.self === 3 &&
            row.lead === 3,
        ),
    ),
  );
  const index = data.assessments.findIndex(
    (row) => row.employeeId === employee.id && row.skillId === basic.id,
  );
  return {
    excel,
    data,
    employee,
    base: evaluateRole(data, query).points,
    basic,
    assessment: required(data.assessments[index]),
    detailRow: index + 5,
    catalogueRow: data.skills.indexOf(basic) + 5,
  };
}

export function emptyRole({ excel, employee }: Probe): string {
  try {
    excel.set("Сотрудники", "C5", "");
    assert.equal(excel.value("Сводка по ролям", "E7"), "");
    assert.equal(excel.value("Сводка по ролям", "F7"), "");
    return "Пустая основная роль остаётся пустой в сводке и не становится 0.";
  } finally {
    excel.set("Сотрудники", "C5", employee.role);
  }
}

export function leadZero(probe: Probe): string {
  const { excel, base, basic, assessment, detailRow, catalogueRow } = probe;
  try {
    excel.set("Детальный", `H${detailRow}`, 0);
    assert.equal(Number(excel.value("Сводка по ролям", "I7")), base - weight(basic));
    assert.equal(Number(excel.value("Карта навыков", `C${catalogueRow}`)), 0);
    excel.set("Детальный", `H${detailRow}`, "");
    excel.set("Детальный", `G${detailRow}`, "");
    assert.equal(excel.value("Сводка по ролям", "N7"), "Неполная оценка");
    assert.equal(Number(excel.value("Сводка по ролям", "L7")), 1 - weight(basic) / 1000);
    assert.equal(excel.value("Карта навыков", `C${catalogueRow}`), "");
    return "Ноль лида перекрывает самооценку; пустота снижает покрытие без уменьшения максимума и остаётся пустой на карте.";
  } finally {
    excel.set("Детальный", `G${detailRow}`, required(assessment.self));
    excel.set("Детальный", `H${detailRow}`, required(assessment.lead));
  }
}

export function threshold({ excel }: Probe): string {
  try {
    excel.set("Правила", "F8", 0.5);
    assert.equal(excel.value("Сводка по ролям", "N7"), "Senior");
    return "Изменение порога с 70% на 50% сразу меняет расчётный уровень.";
  } finally {
    excel.set("Правила", "F8", 0.7);
  }
}

function donorOf({ data, employee }: Probe): Competency {
  const skills = new Map(data.skills.map((skill) => [skill.id, skill]));
  const donor = required(
    data.assessments.find(
      (row) =>
        row.employeeId === employee.id &&
        row.lead === 0 &&
        weight(required(skills.get(row.skillId))) > 0,
    ),
  );
  return required(skills.get(donor.skillId));
}

export function weights(probe: Probe): string {
  const { excel, data, base, basic, catalogueRow } = probe;
  const donor = donorOf(probe);
  const donorRow = data.skills.indexOf(donor) + 5;
  try {
    excel.set("Компетенции и веса", `F${catalogueRow}`, weight(basic) + 1);
    assert.equal(excel.value("Сводка по ролям", "N7"), "Ошибка правил или весов");
    excel.set("Компетенции и веса", `F${donorRow}`, weight(donor) - 1);
    assert.equal(excel.value("Компетенции и веса", "B3"), "OK");
    assert.equal(Number(excel.value("Сводка по ролям", "I7")), base + 1);
    return "Несбалансированные веса блокируют грейд; сбалансированное перераспределение пересчитывает баллы.";
  } finally {
    excel.set("Компетенции и веса", `F${catalogueRow}`, weight(basic));
    excel.set("Компетенции и веса", `F${donorRow}`, weight(donor));
  }
}

export function renamedBlock(probe: Probe): string {
  const { excel, data, base, basic, detailRow, catalogueRow } = probe;
  const last = data.skills.length + 4;
  const filter = `autofilter range range "A4:G${last}" of worksheet "Карта навыков" of w field 1`;
  try {
    excel.set("Компетенции и веса", `B${catalogueRow}`, "Проверочный блок");
    assert.equal(excel.value("Детальный", `E${detailRow}`), "Проверочный блок");
    assert.equal(excel.value("Карта навыков", `A${catalogueRow}`), "Проверочный блок");
    const count = excel.apple(
      `${filter} criteria1 "Проверочный блок"\nset n to 0\nrepeat with r from 5 to ${last}\nif hidden of entire row of range ("A" & r) of worksheet "Карта навыков" of w is false then set n to n + 1\nend repeat\nreturn n`,
    );
    assert.equal(Number(count), 1);
    assert.equal(Number(excel.value("Сводка по ролям", "I7")), base);
    return "Переименование блока обновляет детализацию, карту и список фильтра; фильтр оставляет ровно один навык, баллы сохранены.";
  } finally {
    excel.set("Компетенции и веса", `B${catalogueRow}`, basic.block);
    excel.apple(filter);
  }
}

export function allMarks({ excel, data, employee }: Probe): string {
  const rows = data.assessments.filter((row) => row.employeeId === employee.id);
  const start = data.assessments.indexOf(required(rows[0])) + 5;
  const range = `G${start}:H${start + rows.length - 1}`;
  try {
    excel.set("Детальный", range, 3);
    for (const row of numbers(5, 9)) {
      assert.equal(Number(excel.value("Сводка по ролям", `I${row}`)), 1000);
      assert.equal(excel.value("Сводка по ролям", `N${row}`), "Senior+");
    }
    excel.set("Детальный", range, 0);
    for (const row of numbers(5, 9))
      assert.equal(excel.value("Сводка по ролям", `N${row}`), "Нет знаний по роли");
    return "Все оценки 3 дают ровно 1000 во всех пяти ролях; все оценки 0 дают отсутствие знаний, а не «Junior».";
  } finally {
    const values = rows.map((row) => `{${row.self ?? '""'},${row.lead ?? '""'}}`).join(",");
    excel.apple(
      `set value of range "${range}" of worksheet "Детальный" of w to {${values}}\ncalculate full`,
    );
  }
}

export function brokenMark({ excel, assessment, detailRow }: Probe): string {
  try {
    excel.set("Детальный", `H${detailRow}`, 4);
    assert.equal(excel.value("Сводка по ролям", "N7"), "Ошибка данных");
    return "Недопустимая оценка, вставленная в обход проверки ввода, блокирует грейд.";
  } finally {
    excel.set("Детальный", `H${detailRow}`, required(assessment.lead));
  }
}
