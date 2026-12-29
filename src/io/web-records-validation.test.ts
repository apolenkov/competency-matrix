import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../logic/required.ts";
import { matrixFixture } from "./web-records.fixtures.ts";
import { workbookToRecords } from "./web-records.ts";

test("загрузка проверяет диапазон оценки, роль и уровень без ID людей", () => {
  const range = matrixFixture();
  required(range.assessments[0]).self = 4;
  required(range.assessments[1]).lead = -1;
  assert.throws(
    () => workbookToRecords(range),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /^Загрузка отклонена: оценка вне диапазона 0–3/);
      assert.match(error.message, /позиций: 2/);
      assert.match(error.message, /позиции в данных 1, 2/);
      assert.doesNotMatch(error.message, /Иванова|E-101|skill-alpha|\b4\b|-1/);
      return true;
    },
  );
  const role = matrixFixture();
  required(role.employees.find(({ id }) => id === "E-102")).role = "Чужая роль";
  assert.throws(
    () => workbookToRecords(role),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /^Загрузка отклонена: роль сотрудника вне списка ролей/);
      assert.match(error.message, /позиция в данных 2/);
      assert.doesNotMatch(error.message, /Петров|E-102|Чужая/);
      return true;
    },
  );
  const level = matrixFixture();
  required(level.employees.find(({ id }) => id === "E-103")).currentLevel = "Гуру";
  assert.throws(
    () => workbookToRecords(level),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /^Загрузка отклонена: уровень сотрудника вне списка/);
      assert.match(error.message, /позиция в данных 3/);
      assert.doesNotMatch(error.message, /Сидорова|E-103|Гуру/);
      return true;
    },
  );
});

test("загрузка отклоняет повторную строку оценки с позициями и без ID людей", () => {
  const data = matrixFixture();
  data.assessments.push({ ...required(data.assessments[0]) });
  assert.throws(
    () => workbookToRecords(data),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /^Загрузка отклонена: повторяющаяся строка оценки/);
      assert.match(error.message, /позиций: 2/);
      assert.match(error.message, /позиции в данных 1, 21/);
      assert.doesNotMatch(error.message, /E-101|Иванова|skill-alpha/);
      return true;
    },
  );
});
