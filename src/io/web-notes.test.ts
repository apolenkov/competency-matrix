import assert from "node:assert/strict";
import test from "node:test";

import { decodeBookNote, hasUnlabeledSelfLines } from "./web-notes.ts";

const REPEATED_NOTE = [
  "Самооценка: первая строка",
  "продолжение",
  "Оценка лида: вывод",
  "ещё строка",
  "Самооценка: вторая запись",
].join("\n");

test("префиксы методов разбираются в любом порядке и числе, строки продолжают запись", () => {
  const reversed = decodeBookNote("Оценка лида: замечание\nСамооценка: пример", true, true);
  assert.deepEqual(reversed, { selfNote: "пример", leadNote: "замечание", cannotRate: false });
  const repeated = decodeBookNote(REPEATED_NOTE, true, true);
  assert.ok(repeated);
  assert.deepEqual(repeated, {
    selfNote: "первая строка\nпродолжение\nвторая запись",
    leadNote: "вывод\nещё строка",
    cannotRate: false,
  });
});

test("метка старых книг «Оценка техлида» читает так же, как новая «Оценка лида»", () => {
  const oldBook = decodeBookNote("Оценка техлида: замечание\nСамооценка: пример", true, true);
  const newBook = decodeBookNote("Оценка лида: замечание\nСамооценка: пример", true, true);
  assert.deepEqual(oldBook, newBook);
  assert.deepEqual(oldBook, { selfNote: "пример", leadNote: "замечание", cannotRate: false });
  assert.equal(hasUnlabeledSelfLines("Оценка техлида: вывод\nпродолжение"), false);
  assert.equal(decodeBookNote("старый комментарий\nОценка техлида: замечание", true, false), null);
});

test("текст без префикса всегда отдаётся лиду, а голое «Не могу оценить» отклоняется", () => {
  assert.deepEqual(decodeBookNote("в боёвке не применяла", true, false), {
    selfNote: "",
    leadNote: "в боёвке не применяла",
    cannotRate: false,
  });
  assert.deepEqual(decodeBookNote("в боёвке не применяла", false, true), {
    selfNote: "",
    leadNote: "в боёвке не применяла",
    cannotRate: false,
  });
  assert.equal(decodeBookNote("общий текст", true, true), null);
  assert.equal(decodeBookNote("без оценок", false, false), null);
  assert.equal(decodeBookNote("Не могу оценить: нет опыта", true, false), null);
  assert.equal(decodeBookNote("Не могу оценить: нет опыта", false, true), null);
});

test("примечание без метки при одной самооценке сотрудник не видит", () => {
  const decoded = decodeBookNote("комментарий без метки", true, false);
  assert.ok(decoded);
  assert.equal(decoded.selfNote, "");
  assert.equal(decoded.leadNote, "комментарий без метки");
});

test("строки без метки считаются только в примечаниях сотрудника", () => {
  assert.equal(hasUnlabeledSelfLines("Самооценка: пример\nпродолжение"), true);
  assert.equal(hasUnlabeledSelfLines("Самооценка: пример"), false);
  assert.equal(hasUnlabeledSelfLines("Оценка лида: вывод\nпродолжение"), false);
  assert.equal(hasUnlabeledSelfLines("Оценка лида: вывод\nСамооценка: пример\nпродолжение"), true);
  assert.equal(hasUnlabeledSelfLines("Самооценка: одна\nСамооценка: вторая"), false);
  assert.equal(hasUnlabeledSelfLines("комментарий без метки"), false);
  assert.equal(hasUnlabeledSelfLines(""), false);
  assert.equal(hasUnlabeledSelfLines("Самооценка: пример\nоценка лида: подделка"), false);
});

const LINE_SEPARATOR = "\u{2028}";
const PARAGRAPH_SEPARATOR = "\u{2029}";
const NEXT_LINE = "\u{85}";
const LINE_BREAKS = ["\r\n", "\r", "\n", LINE_SEPARATOR, PARAGRAPH_SEPARATOR, NEXT_LINE];

test("метки ищутся при любых переносах строк, включая одиночный CR", () => {
  for (const lineBreak of LINE_BREAKS) {
    assert.deepEqual(
      decodeBookNote(`Оценка лида: замечание${lineBreak}Самооценка: пример`, true, true),
      { selfNote: "пример", leadNote: "замечание", cannotRate: false },
    );
    assert.equal(decodeBookNote(`вывод${lineBreak}Самооценка: подделка`, false, true), null);
  }
});

test("«Не могу оценить» распознаётся только в форме лида", () => {
  const labeled = "Оценка лида: Не могу оценить: нет данных";
  assert.deepEqual(decodeBookNote(labeled, true, false), {
    selfNote: "",
    leadNote: "нет данных",
    cannotRate: true,
  });
  assert.deepEqual(decodeBookNote(labeled, true, true), {
    selfNote: "",
    leadNote: "Не могу оценить: нет данных",
    cannotRate: false,
  });
});

test("метки ищутся в любой строке, а строки, похожие на метку, отклоняются", () => {
  assert.equal(decodeBookNote("старый комментарий\nОценка лида: замечание", true, false), null);
  assert.equal(decodeBookNote("Оценка лида:слабый", true, false), null);
  assert.equal(decodeBookNote("Оценка лида", true, false), null);
  assert.equal(decodeBookNote("Самооценка: пример\nоценка лида: слабый", true, false), null);
  assert.equal(decodeBookNote("Оценка лида: вывод\nсамооценка: подделка", true, true), null);
  assert.deepEqual(
    decodeBookNote(
      "Оценка лида: первый вывод\nОценка лида: Не могу оценить: нет данных",
      false,
      false,
    ),
    { selfNote: "", leadNote: "первый вывод\nнет данных", cannotRate: true },
  );
});
