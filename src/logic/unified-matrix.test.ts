import assert from "node:assert/strict";
import test from "node:test";

import sample from "../../data/catalog.json" with { type: "json" };
const ROLES = sample.roles;

import { evaluateRole, type RoleResult } from "./evaluate-role.ts";
import { required } from "./required.ts";
import type { MatrixData } from "./unified-model.ts";
import { validateMatrix } from "./validate-matrix.ts";

function fixture(): MatrixData {
  return {
    skills: [90, 210, 700].map((weight, index) => ({
      id: `skill-${index}`,
      block: "Книгии",
      name: `Навык ${index}`,
      sourceBlock: "Library",
      sourceName: `Навык ${index}`,
      weights: Array.from({ length: ROLES.length }, () => weight),
    })),
    employees: [
      {
        id: "person",
        name: "Сотрудник",
        role: "Каталогизатор",
        currentLevel: "Middle",
      },
    ],
    assessments: [3, 1, 2].map((self, index) => ({
      period: 202_609,
      employeeId: "person",
      skillId: `skill-${index}`,
      self,
      lead: null,
      note: "",
      source: "Анкета",
    })),
    thresholds: [0, 0.4, 0.7, 0.85],
  };
}

function evaluate(data: MatrixData, role: number): RoleResult {
  return evaluateRole(data, { period: 202_609, employeeId: "person", role });
}

function rowAt(data: MatrixData, index: number) {
  return required(data.assessments[index]);
}

function skillAt(data: MatrixData, index: number) {
  return required(data.skills[index]);
}

test("минимум берётся по навыку, включая явный ноль; одна оценка сохраняется предварительно", () => {
  const data = fixture();
  rowAt(data, 0).lead = 0;
  const result = evaluate(data, 2);
  assert.equal(result.points, 536.7);
  assert.equal(result.selfPoints, 626.7);
  assert.equal(result.coverage, 1);
  assert.equal(result.leadCoverage, 0.09);
  assert.equal(result.level, "Middle");
  assert.equal(result.status, "Предварительно");
  assert.equal(result.pendingReviewCount, 2);
  assert.equal(result.pendingReviewPoints, 536.7);
  rowAt(data, 1).lead = 3;
  assert.equal(evaluate(data, 2).points, 536.7);
  assert.equal(evaluate(data, 2).pendingReviewCount, 1);
  assert.equal(evaluate(data, 2).pendingReviewPoints, 466.7);
  for (const row of data.assessments) Object.assign(row, { self: null, lead: 3 });
  assert.equal(evaluate(data, 2).points, 1000);
  assert.equal(evaluate(data, 2).pendingReviewCount, 0);
  assert.equal(evaluate(data, 2).pendingReviewPoints, 0);
  assert.equal(evaluate(data, 2).status, "Предварительно");
});

test("пустота не превращается в ноль и не уменьшает максимум роли", () => {
  const data = fixture();
  rowAt(data, 2).self = null;
  const result = evaluate(data, 0);
  assert.equal(result.maximum, 1000);
  assert.equal(result.points, 160);
  assert.equal(result.coverage, 0.3);
  assert.equal(result.level, "Неполная оценка");
  assert.equal(result.pendingReviewCount, 2);
  assert.equal(result.pendingReviewPoints, 160);
  rowAt(data, 2).self = 0;
  assert.equal(evaluate(data, 0).coverage, 1);
  assert.equal(evaluate(data, 0).pendingReviewCount, 3);
  rowAt(data, 2).lead = 0;
  assert.equal(evaluate(data, 0).pendingReviewCount, 2);
  rowAt(data, 2).lead = null;
  skillAt(data, 2).weights[0] = 0;
  skillAt(data, 0).weights[0] = 790;
  data.assessments.push(
    { ...rowAt(data, 0), employeeId: "other" },
    { ...rowAt(data, 0), period: 202_608 },
  );
  assert.equal(evaluate(data, 0).pendingReviewCount, 2);
  assert.equal(evaluate(data, 0).pendingReviewPoints, 860);
});

test("равномерная шкала сохраняет максимум, различает отсутствие знаний и грейд", () => {
  const data = fixture();
  for (const [rating, points, level] of [
    [0, 0, "Нет знаний по роли"],
    [1, 333.3, "Junior"],
    [2, 666.7, "Middle"],
    [3, 1000, "Senior+"],
  ] as const) {
    for (const row of data.assessments) Object.assign(row, { self: rating, lead: rating });
    for (const role of ROLES.keys()) {
      const result = evaluate(data, role);
      assert.equal(result.points, points);
      assert.equal(result.level, level);
      assert.equal(result.status, "Проверено лидом");
    }
  }
});

test("порог применяется включительно, legacy 1,5 сохраняется; перемещение блока не меняет расчёт", () => {
  const data = fixture();
  for (const row of data.assessments) row.self = 1.5;
  data.thresholds[2] = 0.5;
  assert.equal(evaluate(data, 2).level, "Senior");
  skillAt(data, 0).block = "Другой блок";
  assert.equal(evaluate(data, 2).points, 500);
  validateMatrix(data, ROLES);
});

test("некорректные веса, оценки, пороги и повторная оценка блокируют импорт", () => {
  const cases: ((data: MatrixData) => void)[] = [
    (data) => {
      skillAt(data, 0).weights[0] = 91;
    },
    (data) => {
      skillAt(data, 0).weights[0] = -1;
    },
    (data) => {
      rowAt(data, 0).self = 4;
    },
    (data) => {
      rowAt(data, 0).lead = NaN;
    },
    (data) => {
      Object.assign(data.thresholds, { 2: 0.4 });
    },
    (data) => {
      data.assessments.push({ ...rowAt(data, 0) });
    },
    (data) => {
      rowAt(data, 0).skillId = "unknown";
    },
  ];
  for (const mutate of cases) {
    const data = fixture();
    mutate(data);
    assert.throws(() => {
      validateMatrix(data, ROLES);
    });
  }
});

test("расхождение с лидом сравнивает только навыки с обеими оценками", () => {
  const data = fixture();
  assert.equal(evaluate(data, 2).leadDifference, null);
  rowAt(data, 0).lead = 0;
  assert.equal(evaluate(data, 2).leadDifference, -90);
  rowAt(data, 1).lead = 3;
  assert.equal(evaluate(data, 2).leadDifference, 50);
  rowAt(data, 0).self = null;
  assert.equal(evaluate(data, 2).leadDifference, 140);
  for (const row of data.assessments) Object.assign(row, { self: null, lead: 3 });
  assert.equal(evaluate(data, 2).leadDifference, null);
  rowAt(data, 0).self = 1.5;
  rowAt(data, 0).lead = 1.125;
  assert.equal(evaluate(data, 2).leadDifference, -11.3);
});
