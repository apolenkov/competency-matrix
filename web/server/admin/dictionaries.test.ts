// Reference books: add, rename, move, delete with a replacement and bring back.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { type Api, callerOf, idOf } from "../api/caller.fixtures.ts";
import { ADMIN, refusal, TALKING, training, WAITING } from "../review/blind.fixtures.ts";

type Client = Awaited<ReturnType<typeof training>>;
type Kind = "job" | "grade" | "level" | "stage" | "scale";

async function namesIn(api: Api, kind: Kind): Promise<string[]> {
  const books = await api.dictionaries();
  return books[kind].map(({ name }) => name);
}

async function withTitles(client: Client): Promise<Api> {
  const api = callerOf(client, ADMIN);
  await api.saveEntry({ kind: "grade", name: "Первый" });
  const gradeId = await idOf(api, "grade", "Первый");
  await api.saveEntry({ kind: "job", name: "Инженер", gradeId });
  await api.saveEntry({ kind: "job", name: "Эксперт" });
  return api;
}

test("a used job title is deleted only with a replacement and comes back to its people", async (t) => {
  const client = await training(t);
  const api = await withTitles(client);
  const [id, other] = [await idOf(api, "job", "Инженер"), await idOf(api, "job", "Эксперт")];
  await client.person.update({ where: { id: TALKING }, data: { jobTitleId: id } });
  const bare = api.deleteEntry({ kind: "job", id });
  assert.equal(await refusal(bare), "«Инженер» используется: выберите замену");
  await api.deleteEntry({ kind: "job", id, replacementId: other });
  const moved = await client.person.findUniqueOrThrow({ where: { id: TALKING } });
  assert.equal(moved.jobTitleId, other);
  const [entry] = await api.trash();
  await api.restore({ trashId: required(entry).id });
  const back = await client.person.findUniqueOrThrow({ where: { id: TALKING } });
  assert.equal(back.jobTitleId, id);
});

test("values are renamed and moved; a twin or an empty name is refused", async (t) => {
  const client = await training(t);
  const api = await withTitles(client);
  const id = await idOf(api, "job", "Эксперт");
  await api.moveEntry({ kind: "job", id, step: -1 });
  assert.deepEqual(await namesIn(api, "job"), ["Эксперт", "Инженер"]);
  assert.equal(
    await refusal(api.saveEntry({ kind: "job", id, name: "Инженер" })),
    "Такое название уже есть",
  );
  assert.equal(await refusal(api.saveEntry({ kind: "job", name: " " })), "Введите название");
  const edge = api.moveEntry({ kind: "job", id, step: -1 });
  assert.equal(await refusal(edge), "Дальше двигать некуда");
});

test("levels keep their thresholds, and the next period takes them", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.saveEntry({ kind: "level", name: "Ведущий", fromPoints: 950 });
  const lowest = await idOf(api, "level", "Junior");
  await api.moveEntry({ kind: "level", id: lowest, step: 1 });
  assert.deepEqual(await namesIn(api, "level"), [
    "Middle",
    "Junior",
    "Senior",
    "Senior+",
    "Ведущий",
  ]);
  const taken = api.saveEntry({ kind: "level", name: "Ещё", fromPoints: 950 });
  assert.equal(await refusal(taken), "Такой порог уже занят");
  const bottom = api.deleteEntry({ kind: "level", id: lowest });
  assert.equal(await refusal(bottom), "Нижний уровень удалить нельзя");
  const period = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  await api.closePeriod({ periodId: period.id });
  await api.openPeriod();
  const next = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  const catalog = next.catalog as { thresholds: number[]; levelNames: string[] };
  assert.deepEqual(catalog.thresholds, [0, 0.4, 0.7, 0.85, 0.95]);
  assert.equal(catalog.levelNames[4], "Ведущий");
});

test("the scale keeps its four marks and lets their names change", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.saveEntry({ kind: "scale", id: "0", name: "нет" });
  await api.moveEntry({ kind: "scale", id: "0", step: 1 });
  const names = await namesIn(api, "scale");
  assert.deepEqual(names.slice(0, 2), ["с помощью", "нет"]);
  for (const action of [
    api.saveEntry({ kind: "scale", name: "пятая" }),
    api.deleteEntry({ kind: "scale", id: "3" }),
  ]) {
    assert.match(await refusal(action), /только переименовать/u);
  }
});

async function bringBack(api: Api, name: string): Promise<void> {
  const deleted = await api.trash();
  await api.restore({ trashId: required(deleted.find((row) => row.name === name)).id });
}

test("a returned value takes a place of its own and can be moved again", async (t) => {
  const client = await training(t);
  const api = await withTitles(client);
  await api.deleteEntry({ kind: "job", id: await idOf(api, "job", "Эксперт") });
  await api.saveEntry({ kind: "job", name: "Новая" });
  await bringBack(api, "Эксперт");
  assert.deepEqual(await namesIn(api, "job"), ["Инженер", "Новая", "Эксперт"]);
  const rows = await client.jobTitle.findMany({ where: { deletedAt: null } });
  assert.equal(new Set(rows.map(({ position }) => position)).size, rows.length);
  await api.moveEntry({ kind: "job", id: await idOf(api, "job", "Эксперт"), step: -1 });
  assert.deepEqual(await namesIn(api, "job"), ["Инженер", "Эксперт", "Новая"]);
});

test("only the living use a value, and the deleted ones follow its replacement", async (t) => {
  const client = await training(t);
  const api = await withTitles(client);
  const [id, other] = [await idOf(api, "job", "Инженер"), await idOf(api, "job", "Эксперт")];
  const where = { id: { in: [TALKING, WAITING] } };
  await client.person.updateMany({ where, data: { jobTitleId: id } });
  await client.person.update({ where: { id: WAITING }, data: { deletedAt: new Date() } });
  const usesOf = async (): Promise<number | undefined> => {
    const { job } = await api.dictionaries();
    return job.find((row) => row.id === id)?.uses;
  };
  assert.equal(await usesOf(), 1);
  await api.deleteEntry({ kind: "job", id, replacementId: other });
  const moved = await client.person.findUniqueOrThrow({ where: { id: WAITING } });
  assert.equal(moved.jobTitleId, other);
  await client.person.update({ where: { id: TALKING }, data: { jobTitleId: null } });
  await api.deleteEntry({ kind: "job", id: other });
  assert.deepEqual(await namesIn(api, "job"), []);
});

test("a returned value drops a link to what was deleted meanwhile", async (t) => {
  const client = await training(t);
  const api = await withTitles(client);
  await api.deleteEntry({ kind: "job", id: await idOf(api, "job", "Инженер") });
  await api.deleteEntry({ kind: "grade", id: await idOf(api, "grade", "Первый") });
  await bringBack(api, "Инженер");
  const { job } = await api.dictionaries();
  assert.equal(required(job.find(({ name }) => name === "Инженер")).gradeId, null);

  await api.saveEntry({ kind: "level", name: "Ведущий", fromPoints: 950 });
  const expectedLevelId = await idOf(api, "level", "Ведущий");
  await api.saveEntry({ kind: "grade", name: "Второй", expectedLevelId });
  await api.deleteEntry({ kind: "grade", id: await idOf(api, "grade", "Второй") });
  await api.deleteEntry({ kind: "level", id: expectedLevelId });
  await bringBack(api, "Второй");
  const { grade } = await api.dictionaries();
  assert.equal(required(grade.find(({ name }) => name === "Второй")).expectedLevelId, null);
});

test("a skill does not come back into a deleted stage", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.saveEntry({ kind: "stage", name: "Пробный этап" });
  const stageId = await idOf(api, "stage", "Пробный этап");
  await api.saveSkill({ name: "Пробный навык", about: "", stageId });
  const skill = await client.skill.findFirstOrThrow({ where: { name: "Пробный навык" } });
  await api.deleteSkill({ skillId: skill.id });
  await api.deleteEntry({ kind: "stage", id: stageId });
  assert.match(await refusal(bringBack(api, "Пробный навык")), /сначала верните этап/u);
  await bringBack(api, "Пробный этап");
  await bringBack(api, "Пробный навык");
  assert.equal(await client.skill.count({ where: { id: skill.id, deletedAt: null } }), 1);
});
