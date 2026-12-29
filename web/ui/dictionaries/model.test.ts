import assert from "node:assert/strict";
import test from "node:test";

import type { DictionaryRow } from "../../contract/dictionaries.ts";
import {
  canDelete,
  canMove,
  deleteAsk,
  draftOf,
  EMPTY_DRAFT,
  entryInput,
  isBottomLevel,
  nameProblem,
  pointsProblem,
  replacementOptions,
  replaceNote,
  rowNote,
  saveProblem,
  sideFieldOf,
  startingDraft,
} from "./model.ts";

function row(over: Partial<DictionaryRow> = {}): DictionaryRow {
  return {
    id: "x",
    name: "X",
    uses: 0,
    holders: 0,
    gradeId: null,
    expectedLevelId: null,
    from: null,
    about: "",
    ...over,
  };
}

const LEVELS: readonly DictionaryRow[] = [
  row({ id: "l0", name: "Junior", from: 0 }),
  row({ id: "l1", name: "Middle", from: 400 }),
];

test("the note of a job title tells its people and its usual grade", () => {
  const rows = [row({ id: "j", uses: 2, gradeId: "g1" })];
  const grades = [row({ id: "g1", name: "B2" })];
  assert.equal(rowNote("job", rows[0] ?? row(), grades), "у 2 человек · обычный грейд B2");
  assert.equal(rowNote("grade", row({ uses: 1 }), []), "у 1 человека · ожидаемый уровень: —");
});

test("the note of a level counts people, the note of a stage counts skills", () => {
  assert.equal(rowNote("level", row({ uses: 1 }), []), "1 человек на уровне · баллы от 0");
  assert.equal(rowNote("stage", row({ uses: 3, about: "пропуск" }), []), "3 навыка · пропуск");
});

test("the scale tells nothing about its use, an empty note stays empty", () => {
  assert.equal(rowNote("scale", row({ uses: 5 }), []), "");
  assert.equal(rowNote("job", row(), []), "");
});

test("the name check answers like the server", () => {
  assert.equal(nameProblem("", []), "Введите название");
  assert.equal(nameProblem("B1", ["B1"]), "Такое название уже есть");
  assert.equal(nameProblem(" B1 ", ["B2"]), "");
});

test("a threshold is a whole number of points no one else holds", () => {
  assert.equal(pointsProblem("", LEVELS, "l1"), "Введите число");
  assert.equal(pointsProblem("4,5", LEVELS, "l1"), "Введите число");
  assert.equal(pointsProblem("1500", LEVELS, "l1"), "Порог — число от 0 до 1000");
  assert.equal(pointsProblem("400", LEVELS, "l1"), "");
  assert.equal(pointsProblem("400", LEVELS, undefined), "Такой порог уже занят");
});

test("a refused save names the problem on a row exactly as on adding", () => {
  const editing = row({ id: "l1", name: "Middle", from: 400 });
  assert.equal(
    saveProblem({ kind: "level", draft: { ...EMPTY_DRAFT, name: "" }, rows: LEVELS, editing }),
    "Введите название",
    "empty name is not silent",
  );
  assert.equal(
    saveProblem({
      kind: "level",
      draft: { ...EMPTY_DRAFT, name: "Junior", from: "100" },
      rows: LEVELS,
      editing,
    }),
    "Такое название уже есть",
    "a taken name is not silent",
  );
  assert.equal(
    saveProblem({
      kind: "level",
      draft: { ...EMPTY_DRAFT, name: "Senior", from: "0" },
      rows: LEVELS,
      editing,
    }),
    "Такой порог уже занят",
    "an occupied threshold is not silent",
  );
  assert.equal(
    saveProblem({
      kind: "level",
      draft: { ...EMPTY_DRAFT, name: "Senior", from: "400" },
      rows: LEVELS,
      editing,
    }),
    "",
    "its own threshold of 400 is kept, not read as taken",
  );
});

test("the scale only renames, the bottom level stays at zero", () => {
  assert.equal(canDelete("scale", row()), false);
  assert.equal(canDelete("level", row({ from: 0 })), false);
  assert.equal(canDelete("level", row({ from: 400 })), true);
  assert.equal(canDelete("job", row()), true);
});

test("уровни и шкала не дают стрелок перестановки, остальные книги дают", () => {
  assert.equal(canMove("job"), true);
  assert.equal(canMove("grade"), true);
  assert.equal(canMove("stage"), true);
  assert.equal(canMove("level"), false);
  assert.equal(canMove("scale"), false);
});

test("a used value trades its holders to one of the others", () => {
  assert.deepEqual(replacementOptions(LEVELS, "l1"), [LEVELS[0]]);
  assert.deepEqual(deleteAsk(row({ name: "B1" })), {
    question: "Удалить «B1»?",
    note: "Вернуть можно в течение 30 дней.",
  });
  assert.equal(replaceNote("job", row({ name: "B1", uses: 2 })), "«B1» у 2 человек. Заменить на:");
});

test("a value held only by job titles or grades does not say «у 0 человек»", () => {
  assert.equal(
    replaceNote("grade", row({ name: "B2", uses: 0, holders: 3 })),
    "«B2» используется. Заменить на:",
  );
});

test("the payload carries only what the book holds", () => {
  const draft = {
    ...EMPTY_DRAFT,
    name: " Ведущий ",
    gradeId: "g1",
    expectedLevelId: "l1",
    from: "400",
    about: "ядро",
  };
  assert.deepEqual(entryInput("job", "j1", draft), {
    id: "j1",
    kind: "job",
    name: "Ведущий",
    gradeId: "g1",
  });
  assert.deepEqual(entryInput("grade", undefined, draft), {
    kind: "grade",
    name: "Ведущий",
    expectedLevelId: "l1",
  });
  assert.deepEqual(entryInput("level", "l1", draft), {
    id: "l1",
    kind: "level",
    name: "Ведущий",
    fromPoints: 400,
  });
  assert.deepEqual(entryInput("stage", undefined, draft), {
    kind: "stage",
    name: "Ведущий",
    about: "ядро",
  });
  assert.deepEqual(entryInput("scale", "2", draft), {
    id: "2",
    kind: "scale",
    name: "Ведущий",
  });
});

test("empty choices travel as null, a draft reads its row back", () => {
  const empty = { ...EMPTY_DRAFT, name: "X" };
  assert.deepEqual(entryInput("job", undefined, empty), { kind: "job", name: "X", gradeId: null });
  assert.deepEqual(draftOf(row({ name: "C1", expectedLevelId: "l1", from: 400 })), {
    name: "C1",
    gradeId: "",
    expectedLevelId: "l1",
    from: "400",
    about: "",
  });
});

test("a new grade stands with the first level chosen", () => {
  assert.equal(startingDraft("grade", LEVELS).expectedLevelId, "l0");
  assert.equal(startingDraft("job", LEVELS), EMPTY_DRAFT);
});

test("у ступени шкалы в форме нет выбора рядом с названием", () => {
  assert.equal(sideFieldOf("scale"), "none");
  assert.equal(sideFieldOf("level"), "points");
  assert.equal(sideFieldOf("stage"), "about");
  assert.equal(sideFieldOf("job"), "pick");
  assert.equal(sideFieldOf("grade"), "pick");
});

test("нижний уровень узнаётся по сохранённому порогу, а не по набранному", () => {
  const line = { name: "", uses: 0, holders: 0, gradeId: null, expectedLevelId: null, about: "" };
  const rows: readonly DictionaryRow[] = [
    { ...line, id: "low", from: 0 },
    { ...line, id: "mid", from: 400 },
  ];
  assert.equal(isBottomLevel("level", rows, "low"), true);
  assert.equal(isBottomLevel("level", rows, "mid"), false, "поле порога не запирается");
  assert.equal(isBottomLevel("level", rows, ""), false);
  assert.equal(isBottomLevel("scale", rows, "low"), false);
});
