import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import { required } from "../logic/required.ts";
import {
  applyNoteEdits,
  assessmentIn,
  matrixFixture,
  notedMatrixFixture,
  type NoteEdit,
  ratingKeyOf,
  ratingMap,
  readBookOf,
  RENAMED_SKILL,
} from "./web-records.fixtures.ts";
import { workbookToRecords } from "./web-records.ts";
import { withDirectory } from "./workbook.fixtures.ts";

const NOTE_SIDES = [
  { side: "SELF", person: "E-102", skill: "skill-alpha", note: "Пример из работы" },
  { side: "LEAD", person: "E-102", skill: RENAMED_SKILL, note: "Отзыв лида" },
  { side: "SELF", person: "E-102", skill: "skill-gamma", note: "Не могу оценить: нет опыта" },
  { side: "SELF", person: "E-102", skill: "skill-delta", note: "в боёвке не применяла" },
  { side: "SELF", person: "E-103", skill: "skill-alpha", note: "только с префиксом" },
  { side: "SELF", person: "E-103", skill: RENAMED_SKILL, note: "пример" },
  { side: "LEAD", person: "E-103", skill: RENAMED_SKILL, note: "замечание" },
  { side: "SELF", person: "E-103", skill: "skill-gamma", note: "Не могу оценить: не было задач" },
  { side: "SELF", person: "E-103", skill: "skill-delta", note: "Ноль с обеих сторон" },
  { side: "SELF", person: "E-104", skill: RENAMED_SKILL, note: "Первая строка\nВторая строка" },
  {
    side: "LEAD",
    person: "E-104",
    skill: "skill-gamma",
    note: "Не могу оценить: это не пустая ячейка",
  },
  { side: "SELF", person: "E-105", skill: "skill-alpha", note: "Одинаковое ФИО не смешивается" },
  { side: "LEAD", person: "E-105", skill: "skill-delta", note: "только лид" },
  { side: "LEAD", person: "E-101", skill: "skill-gamma", note: "нет данных" },
];

test("примечания из слияния анкет ложатся на свою сторону для каждой записи", async () => {
  await withDirectory("web-records-note-sides", async (directory) => {
    const read = await notedMatrixFixture(directory);
    const records = workbookToRecords(read);
    const map = ratingMap(records.ratings);
    for (const { side, person, skill, note } of NOTE_SIDES) {
      const found = required(map.get(ratingKeyOf(side, person, skill)));
      assert.equal(found.note, note, JSON.stringify([side, person, skill]));
    }
    const actualNotes = records.ratings
      .filter(({ note }) => note !== "")
      .map(({ side, personBookId, skillId, note }) =>
        JSON.stringify([side, personBookId, skillId, note]),
      )
      .toSorted((a, b) => a.localeCompare(b));
    const expectedNotes = NOTE_SIDES.map(({ side, person, skill, note }) =>
      JSON.stringify([side, person, skill, note]),
    ).toSorted((a, b) => a.localeCompare(b));
    assert.deepEqual(actualNotes, expectedNotes);
    assert.equal(map.has(ratingKeyOf("SELF", "E-102", RENAMED_SKILL)), false);
    const emptySelf = required(map.get(ratingKeyOf("SELF", "E-105", "skill-delta")));
    assert.equal(emptySelf.note, "");
    const bookLead = assessmentIn(read, "E-105", "skill-delta");
    assert.equal(bookLead.note, "Оценка лида: только лид");
  });
});

test("порядок записей слияния не влияет на сторону примечания", async () => {
  await withDirectory("web-records-reverse-notes", async (directory) => {
    const edits: NoteEdit[] = [
      { employeeId: "E-105", kind: "review", skillId: "skill-alpha", note: "замечание лида" },
      { employeeId: "E-105", kind: "self", skillId: "skill-alpha", note: "пример сотрудника" },
    ];
    const merged = await applyNoteEdits(matrixFixture(), edits, directory);
    const before = assessmentIn(merged, "E-105", "skill-alpha");
    assert.equal(before.note, "Оценка лида: замечание лида\nСамооценка: пример сотрудника");
    const records = workbookToRecords(merged);
    const map = ratingMap(records.ratings);
    const self = required(map.get(ratingKeyOf("SELF", "E-105", "skill-alpha")));
    assert.equal(self.note, "пример сотрудника");
    const lead = required(map.get(ratingKeyOf("LEAD", "E-105", "skill-alpha")));
    assert.equal(lead.note, "замечание лида");
  });
});

test("несколько записей одной стороны слияния собираются в одну сторону", async () => {
  await withDirectory("web-records-repeat-notes", async (directory) => {
    const first: NoteEdit[] = [
      { employeeId: "E-103", kind: "self", skillId: "skill-gamma", note: "первая" },
    ];
    const second: NoteEdit[] = [
      { employeeId: "E-103", kind: "self", skillId: "skill-gamma", note: "вторая строка" },
    ];
    const once = await applyNoteEdits(matrixFixture(), first, directory);
    const merged = await applyNoteEdits(once, second, directory);
    assert.equal(
      assessmentIn(merged, "E-103", "skill-gamma").note,
      "Самооценка: первая\nСамооценка: вторая строка",
    );
    const records = workbookToRecords(merged);
    const self = required(
      ratingMap(records.ratings).get(ratingKeyOf("SELF", "E-103", "skill-gamma")),
    );
    assert.equal(self.note, "первая\nвторая строка");
  });
});

test("старый комментарий без метки перед блоком лида отклоняется с позициями", async () => {
  await withDirectory("web-records-legacy-before-label", async (directory) => {
    const data = matrixFixture();
    assessmentIn(data, "E-102", "skill-gamma").note = "старый комментарий";
    const merged = await applyNoteEdits(
      data,
      [{ employeeId: "E-102", kind: "review", skillId: "skill-gamma", note: "вывод лида" }],
      directory,
    );
    assert.equal(
      assessmentIn(merged, "E-102", "skill-gamma").note,
      "старый комментарий\nОценка лида: вывод лида",
    );
    assert.throws(
      () => workbookToRecords(merged),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /^Загрузка отклонена: примечание без префикса метода/);
        assert.match(error.message, /позиций: 1/);
        assert.match(error.message, /позиция в данных 7/);
        assert.doesNotMatch(error.message, /старый|вывод|E-102/);
        return true;
      },
    );
  });
});

test("строка, похожая на метку, в анкете отклоняется при слиянии", async () => {
  await withDirectory("web-records-label-line-forms", async (directory) => {
    const badNotes: NoteEdit[] = [
      {
        employeeId: "E-102",
        kind: "review",
        skillId: "skill-gamma",
        note: "вывод\nСамооценка: подделка",
      },
      {
        employeeId: "E-102",
        kind: "self",
        skillId: "skill-gamma",
        note: "пример\nОценка лида:слабый",
      },
      {
        employeeId: "E-102",
        kind: "self",
        skillId: "skill-delta",
        note: "оценка лида:",
      },
    ];
    for (const edit of badNotes)
      await assert.rejects(
        () => applyNoteEdits(matrixFixture(), [edit], directory),
        /похожую на метку/,
      );
  });
});

test("лид дописывает строку под выданный блок — слияние отделяет дописанное", async () => {
  await withDirectory("web-records-append-below-issued", async (directory) => {
    const data = matrixFixture();
    assessmentIn(data, "E-102", "skill-gamma").note = "Самооценка: пример";
    const merged = await applyNoteEdits(
      data,
      [
        {
          employeeId: "E-102",
          kind: "review",
          skillId: "skill-gamma",
          note: "Самооценка: пример\nвывод лида",
        },
      ],
      directory,
    );
    assert.equal(
      assessmentIn(merged, "E-102", "skill-gamma").note,
      "Самооценка: пример\nОценка лида: вывод лида",
    );
    const records = workbookToRecords(merged);
    const ratings = ratingMap(records.ratings);
    const self = required(ratings.get(ratingKeyOf("SELF", "E-102", "skill-gamma")));
    const lead = required(ratings.get(ratingKeyOf("LEAD", "E-102", "skill-gamma")));
    assert.equal(self.note, "пример");
    assert.equal(lead.note, "вывод лида");
  });
});

test("дописанная строка, похожая на метку, отклоняется с именем файла и навыка", async () => {
  await withDirectory("web-records-added-label-line", async (directory) => {
    const data = matrixFixture();
    assessmentIn(data, "E-102", "skill-gamma").note = "Самооценка: пример";
    await assert.rejects(
      () =>
        applyNoteEdits(
          data,
          [
            {
              employeeId: "E-102",
              kind: "review",
              skillId: "skill-gamma",
              note: "Самооценка: пример\nСамооценка: подделка",
            },
          ],
          directory,
        ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /похожую на метку/u);
        assert.match(error.message, /notes-0\.xlsx/u);
        assert.match(error.message, /навык skill-gamma/u);
        assert.doesNotMatch(error.message, /пример|подделка|E-102/u);
        return true;
      },
    );
  });
});

test("«Не могу оценить» распознаётся в любой записи лида, не только первой", async () => {
  await withDirectory("web-records-cannot-rate-later", async (directory) => {
    const data = matrixFixture();
    // The old label on purpose: a book issued before the renaming must read the same.
    assessmentIn(data, "E-104", "skill-delta").note = "Оценка техлида: пока не проверено";
    const merged = await applyNoteEdits(
      data,
      [
        {
          employeeId: "E-104",
          kind: "review",
          skillId: "skill-delta",
          note: "Не могу оценить: нет доступа",
        },
      ],
      directory,
    );
    const records = workbookToRecords(merged);
    const ratings = ratingMap(records.ratings);
    const lead = required(ratings.get(ratingKeyOf("LEAD", "E-104", "skill-delta")));
    assert.equal(lead.cannotRate, true);
    assert.equal(lead.value, null);
    assert.equal(lead.note, "пока не проверено\nнет доступа");
    assert.equal(ratings.has(ratingKeyOf("SELF", "E-104", "skill-delta")), false);
  });
});

test("голое «Не могу оценить» без метки отклоняется с позицией", () => {
  const data = matrixFixture();
  assessmentIn(data, "E-102", "skill-gamma").note = "Не могу оценить: секретный текст";
  assert.throws(
    () => workbookToRecords(data),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /^Загрузка отклонена: примечание без префикса метода/);
      assert.match(error.message, /позиция в данных 7/);
      assert.doesNotMatch(error.message, /секретный|Не могу оценить|Петров|E-102/);
      return true;
    },
  );
});

test("одиночный CR не прячет метку при слиянии и круге через книгу", async () => {
  await withDirectory("web-records-cr-label", async (directory) => {
    const dirty: NoteEdit[] = [
      {
        employeeId: "E-102",
        kind: "review",
        skillId: "skill-gamma",
        note: "вывод\rСамооценка: подделка",
      },
    ];
    await assert.rejects(
      () => applyNoteEdits(matrixFixture(), dirty, directory),
      /похожую на метку/,
    );
    const book = matrixFixture();
    assessmentIn(book, "E-102", "skill-gamma").note = "вывод\rСамооценка: подделка";
    const read = await readBookOf(book, path.join(directory, "cr-label.xlsx"));
    assert.throws(
      () => workbookToRecords(read),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /^Загрузка отклонена: примечание без префикса метода/);
        assert.match(error.message, /позиция в данных 7/);
        assert.doesNotMatch(error.message, /подделка|Петров|E-102/);
        return true;
      },
    );
  });
});

test("текст без префикса при двух или нуле оценок отклоняется с позициями и счётчиком", () => {
  const data = matrixFixture();
  assessmentIn(data, "E-102", "skill-alpha").note = "общий секретный текст";
  assessmentIn(data, "E-102", "skill-delta").note = "черновой текст без оценок";
  assert.throws(
    () => workbookToRecords(data),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /^Загрузка отклонена: примечание без префикса метода/);
      assert.match(error.message, /позиций: 2/);
      assert.match(error.message, /позиции в данных 5, 8/);
      assert.doesNotMatch(error.message, /секретный|черновой|Петров|E-102/);
      return true;
    },
  );
});
