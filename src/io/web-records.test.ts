import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import { required } from "../logic/required.ts";
import { validateMatrix } from "../logic/validate-matrix.ts";
import { ROLES } from "./catalog-files.ts";
import {
  applyNoteEdits,
  assessmentIn,
  matrixFixture,
  matrixWithoutRole,
  NEXT_PERIOD,
  notedMatrixFixture,
  type NoteEdit,
  PERIOD,
  ratingKeyOf,
  ratingMap,
  ratingsFor,
  readBookOf,
  RENAMED_SKILL,
  twoPeriodMatrix,
} from "./web-records.fixtures.ts";
import { workbookToRecords } from "./web-records.ts";
import { withDirectory } from "./workbook.fixtures.ts";

test("чтение книги даёт записи с периодами, каталогом, проверками и сводкой", async () => {
  await withDirectory("web-records-load", async (directory) => {
    const original = await notedMatrixFixture(directory);
    validateMatrix(original, ROLES);
    const read = await readBookOf(original, path.join(directory, "first.xlsx"));
    const records = workbookToRecords(read);
    assert.deepEqual(workbookToRecords(read), records);
    assert.deepEqual(
      records.periods.map(({ code }) => code),
      [PERIOD],
    );
    assert.deepEqual(required(records.periods[0]).catalog.roles, ROLES);
    assert.deepEqual(required(records.periods[0]).catalog.thresholds, read.thresholds);
    assert.equal(records.reviews.length, read.employees.length);
    const reviewKeys = records.reviews.map(({ periodCode, personBookId }) =>
      JSON.stringify([periodCode, personBookId]),
    );
    assert.equal(new Set(reviewKeys).size, reviewKeys.length);
    assert.equal(records.summary.peopleWithoutRole, 0);
    assert.equal(
      records.summary.lostSources,
      read.assessments.filter(({ source }) => source !== "").length,
    );
    assert.ok(records.summary.lostSources > 0);
  });
});

test("записи: пустая оценка — нет строки, ноль, дробь, примечания и «не могу оценить»", async () => {
  await withDirectory("web-records-records", async (directory) => {
    const read = await notedMatrixFixture(directory);
    validateMatrix(read, ROLES);
    const records = workbookToRecords(read);
    const map = ratingMap(records.ratings);
    assert.equal(map.has(ratingKeyOf("SELF", "E-101", "skill-alpha")), false);
    assert.equal(map.has(ratingKeyOf("LEAD", "E-101", "skill-alpha")), false);
    const zero = required(map.get(ratingKeyOf("SELF", "E-101", RENAMED_SKILL)));
    assert.equal(zero.value, 0);
    assert.equal(zero.cannotRate, false);
    assert.equal(zero.note, "");
    const fraction = required(map.get(ratingKeyOf("SELF", "E-101", "skill-gamma")));
    assert.equal(fraction.value, 1.5);
    const two = required(map.get(ratingKeyOf("SELF", "E-101", "skill-delta")));
    assert.equal(two.value, 2);
    assert.equal(two.note, "");
    const cannot = required(map.get(ratingKeyOf("LEAD", "E-101", "skill-gamma")));
    assert.equal(cannot.value, null);
    assert.equal(cannot.cannotRate, true);
    assert.equal(cannot.note, "нет данных");
    const bare = required(map.get(ratingKeyOf("SELF", "E-102", "skill-gamma")));
    assert.equal(bare.cannotRate, false);
    assert.equal(bare.note, "Не могу оценить: нет опыта");
    assert.equal(map.has(ratingKeyOf("LEAD", "E-102", "skill-gamma")), false);
    const noteOnly = ratingsFor(records, "E-102", "skill-delta");
    assert.equal(noteOnly.length, 1);
    assert.equal(required(noteOnly[0]).side, "SELF");
    assert.equal(required(noteOnly[0]).value, null);
    assert.equal(required(noteOnly[0]).note, "в боёвке не применяла");
    assert.ok(
      records.ratings.every(
        (row) => !row.cannotRate || (row.side === "LEAD" && row.value === null),
      ),
    );
    assert.ok(records.ratings.every((row) => row.side !== "SELF" || !row.cannotRate));
    const prefixed = required(map.get(ratingKeyOf("SELF", "E-103", "skill-alpha")));
    assert.equal(prefixed.note, "только с префиксом");
  });
});

test("оценки обоих периодов становятся записями, у периода только месяц и каталог", () => {
  const data = twoPeriodMatrix();
  validateMatrix(data, ROLES);
  const records = workbookToRecords(data);
  assert.deepEqual(
    records.periods.map(({ code }) => code),
    [PERIOD, NEXT_PERIOD],
  );
  for (const period of records.periods) {
    assert.deepEqual(Object.keys(period), ["code", "catalog"]);
    assert.deepEqual(period.catalog.roles, ROLES);
  }
  assert.equal(records.reviews.length, data.employees.length * 2);
});

test("сотрудник без роли: Person без Review, оценки без роли отклоняются, потери в сводке", async () => {
  await withDirectory("web-records-role", async (directory) => {
    const clean = matrixWithoutRole();
    validateMatrix(clean, ROLES);
    const records = workbookToRecords(clean);
    assert.deepEqual(records.summary, {
      peopleWithoutRole: 1,
      lostSources: 0,
      selfUnlabeledNotes: 0,
      selfUnlabeledNotePositions: [],
    });
    const person = required(records.persons.find(({ bookId }) => bookId === "E-106"));
    assert.equal(person.role, null);
    assert.equal(person.assignedLevel, "");
    assert.ok(records.reviews.every(({ personBookId }) => personBookId !== "E-106"));
    assert.ok(records.ratings.every(({ personBookId }) => personBookId !== "E-106"));
    const withRating = matrixWithoutRole();
    assessmentIn(withRating, "E-106", "skill-alpha").self = 2;
    const noteEdits: NoteEdit[] = [
      { employeeId: "E-106", kind: "self", skillId: "skill-alpha", note: "секретное примечание" },
    ];
    const merged = await applyNoteEdits(withRating, noteEdits, directory);
    assert.throws(
      () => workbookToRecords(merged),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /без роли/);
        assert.match(error.message, /позиций: 1/);
        assert.match(error.message, /позиция в данных 21/);
        assert.doesNotMatch(error.message, /Тайная|секретное/);
        return true;
      },
    );
  });
});

test("сводка загрузки считает потерянные значения «Источник»", () => {
  const data = matrixWithoutRole();
  required(data.assessments[0]).source = "Анкета.xlsx";
  required(data.assessments[5]).source = "Анкета 2.xlsx";
  const records = workbookToRecords(data);
  assert.deepEqual(records.summary, {
    peopleWithoutRole: 1,
    lostSources: 2,
    selfUnlabeledNotes: 0,
    selfUnlabeledNotePositions: [],
  });
});

test("сводка загрузки считает самооценки со строками без метки и их позиции", () => {
  const data = matrixFixture();
  // A filled self-rating with a line added below it without a label needs a check.
  assessmentIn(data, "E-102", "skill-alpha").note = "Самооценка: пример\nпродолжение без метки";
  // A labeled self note without continuations is not counted.
  assessmentIn(data, "E-103", "skill-alpha").note = "Самооценка: пример";
  // A labeled lead note with a continuation stays hidden from the employee.
  assessmentIn(data, "E-104", "skill-alpha").note = "Оценка лида: вывод\nпродолжение";
  const records = workbookToRecords(data);
  assert.equal(records.summary.selfUnlabeledNotes, 1);
  const position = data.assessments.findIndex(
    (row) => row.employeeId === "E-102" && row.skillId === "skill-alpha",
  );
  assert.deepEqual(records.summary.selfUnlabeledNotePositions, [position + 1]);
});
