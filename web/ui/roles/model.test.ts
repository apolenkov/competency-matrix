import assert from "node:assert/strict";
import test from "node:test";

import type { RoleViewTopic } from "../../contract/catalog.ts";
import {
  askChoice,
  editChoice,
  markTitle,
  needNote,
  NO_ROW,
  pointsOf,
  pointWord,
  roleDeleteAsk,
  roleProblem,
  scaleNames,
  scoreNote,
  skillDeleteAsk,
  skillNames,
  skillProblem,
} from "./model.ts";

function topic(
  skills: { readonly id: string; readonly need: number; readonly isScored?: boolean }[],
): RoleViewTopic {
  return {
    id: "t",
    name: "Тема",
    about: "",
    skills: skills.map(({ id, need, isScored = need > 0 }) => ({
      id,
      name: id,
      about: "",
      need,
      isScored,
      points: isScored ? 10 : 0,
    })),
  };
}

test("the scale names come by the digit of the step id", () => {
  assert.deepEqual(
    scaleNames([
      { id: "1", name: "с помощью" },
      { id: "3", name: "сложные" },
    ]),
    [undefined, "с помощью", undefined, "сложные"],
  );
});

test("the mark button names its step, or the bare digit when the book is odd", () => {
  const names = ["не знаю", "с помощью", "без помощи", "сложные задачи"];
  assert.equal(markTitle(2, names), "2 · без помощи");
  assert.equal(markTitle(3, []), "3");
});

test("the topic head counts the marks the role asks for", () => {
  assert.equal(
    needNote(
      topic([
        { id: "a", need: 0 },
        { id: "b", need: 2 },
      ]),
    ),
    "нужно 1 из 2 · 10 баллов",
  );
});

test("the role says how many of its needed skills give points", () => {
  const plain = topic([
    { id: "a", need: 2 },
    { id: "b", need: 0 },
  ]);
  const shared = topic([{ id: "c", need: 2, isScored: false }]);
  assert.equal(scoreNote({ topics: [plain] }), "Нужных навыков: 1, все входят в балл.");
  assert.match(
    scoreNote({ topics: [plain, shared] }),
    /^Нужных навыков: 2, в балл входят 1\. Остальные 1 оценивают, но веса/u,
  );
});

test("only a whole number from 0 to 999 stands as points", () => {
  assert.deepEqual(
    ["0", " 25 ", "999", "1000", "-1", "2.5", ""].map((typed) => pointsOf(typed)),
    [0, 25, 999, null, null, null, null],
  );
  assert.deepEqual(
    [1, 3, 25].map((points) => pointWord(points)),
    ["балл", "балла", "баллов"],
  );
});

test("the role name check says the server's two refusals", () => {
  assert.equal(roleProblem("  ", ["A"]), "Введите название роли");
  assert.equal(roleProblem("Аналитик", ["Аналитик"]), "Такая роль уже есть");
  assert.equal(roleProblem(" Аналитик ", ["Ревизор"]), "");
});

test("the skill name check says the server's two refusals", () => {
  assert.equal(skillProblem("", []), "Введите название навыка");
  assert.equal(skillProblem("Go", ["Go"]), "Такой навык уже есть");
  assert.equal(skillProblem("Go", []), "");
});

test("the delete question of a role speaks of its people and of thirty days", () => {
  const kept = "Оценки сохранятся. Вернуть можно в течение 30 дней.";
  const question = "Удалить роль «Библиограф»?";
  assert.deepEqual(roleDeleteAsk("Библиограф", 0), { question, note: kept });
  for (const [people, who] of [
    [1, "1 человек с этой ролью перейдёт"],
    [2, "2 человека с этой ролью перейдут"],
    [5, "5 человек с этой ролью перейдут"],
  ] as const) {
    const ask = roleDeleteAsk("Библиограф", people);
    assert.equal(ask.question, question);
    assert.equal(ask.note, `${who} на подбор по баллам или в другую роль. ${kept}`);
  }
});

test("the delete question of a skill keeps the ratings in history", () => {
  const { question, note = "" } = skillDeleteAsk("GraphQL");
  assert.equal(question, "Удалить навык «GraphQL»?");
  assert.match(note, /сохранятся в истории\. Вернуть можно в течение 30 дней\.$/u);
});

test("the row choice: one open at a time, and the cancel closes the delete ask", () => {
  assert.deepEqual(askChoice("a"), { editing: "", confirming: "a" });
  assert.deepEqual(editChoice("a"), { editing: "a", confirming: "" });
  assert.deepEqual(NO_ROW, { editing: "", confirming: "" });
  assert.notEqual(
    askChoice("a").confirming,
    NO_ROW.confirming,
    "cancel is not the opening of the same question",
  );
  assert.deepEqual(
    editChoice("b"),
    { editing: "b", confirming: "" },
    "opening the edit closes the delete ask of the same topic",
  );
});

test("every skill name of the role answers before the server is asked", () => {
  const view = {
    topics: [
      topic([{ id: "a", need: 1 }]),
      topic([
        { id: "b", need: 0 },
        { id: "c", need: 3 },
      ]),
    ],
  };
  assert.deepEqual(skillNames(view), ["a", "b", "c"]);
});
