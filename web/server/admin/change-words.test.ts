// The journal says what exactly was changed: the old value and the new one.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { callerOf, idOf } from "../api/caller.fixtures.ts";
import { createPerson } from "../people-list/people-list.ts";
import { ADMIN, training, WAITING } from "../review/blind.fixtures.ts";
import { journalEntries } from "./journal.ts";

/**
The changes in words from the newest one, without those of the reference data the tests start from.
*/
async function changes(client: PrismaClient, action: string): Promise<string[]> {
  const journal = await journalEntries(client, ADMIN, { action });
  return journal.map(({ what }) => what.replace(`${action}: `, ""));
}

const CATALOG = "изменены роли и навыки";
const BOOKS = "изменён справочник";
const PEOPLE = "изменён человек";
const TEAM = "изменена команда";

test("a needed mark tells the role, the skill, the old mark and the new one", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const roles = await api.roles();
  const role = required(roles[0]);
  const { topics } = await api.role({ roleId: role.id });
  const skill = required(topics[0]?.skills[0]);
  const target = { roleId: role.id, skillId: skill.id };
  await api.setNeed({ ...target, need: 0 });
  await api.setNeed({ ...target, need: 0 });
  await api.setNeed({ ...target, need: 1 });
  const where = `роль «${role.name}», навык «${skill.name}»: нужная оценка`;
  assert.deepEqual(await changes(client, CATALOG), [`${where} 0 → 1`, `${where} 3 → 0`]);
});

test("a skill tells the old and the new name and topic, and nothing when nothing has changed", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const { stage } = await api.dictionaries();
  const from = required(stage[0]);
  const to = await client.stage.create({ data: { name: "Archive", position: 1 } });
  await api.saveSkill({ name: "Проба", about: "", stageId: from.id });
  const { id: skillId } = await client.skill.findFirstOrThrow({ where: { name: "Проба" } });
  await api.saveSkill({ skillId, name: "Проба", about: "", stageId: from.id });
  await api.saveSkill({ skillId, name: "Опыт", about: "", stageId: to.id });
  await api.saveSkill({ skillId, name: "Опыт", about: "Новый текст", stageId: to.id });
  assert.deepEqual(await changes(client, CATALOG), [
    "навык «Опыт»: описание изменено",
    `навык «Проба»: название «Проба» → «Опыт»; тема «${from.name}» → «${to.name}»`,
    "новый навык «Проба»",
  ]);
});

test("a reference book tells what each value was and what it is now", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.saveEntry({ kind: "grade", name: "Первый" });
  await api.saveEntry({ kind: "grade", name: "Второй" });
  const [first, second] = [await idOf(api, "grade", "Первый"), await idOf(api, "grade", "Второй")];
  await api.saveEntry({ kind: "job", name: "Инженер", gradeId: first });
  const id = await idOf(api, "job", "Инженер");
  await api.saveEntry({ kind: "job", id, name: "Инженер", gradeId: first });
  await api.saveEntry({ kind: "job", id, name: "Эксперт", gradeId: second });
  await api.moveEntry({ kind: "grade", id: second, step: -1 });
  assert.deepEqual(await changes(client, BOOKS), [
    "Грейды HR: порядок, «Второй», место 2 → 1",
    "Должности: «Инженер», название «Инженер» → «Эксперт»; обычный грейд «Первый» → «Второй»",
    "Должности: новое значение «Инженер»",
    "Грейды HR: новое значение «Второй»",
    "Грейды HR: новое значение «Первый»",
  ]);
});

test("a level tells its threshold, a grade its level and a step of the scale its name", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.saveEntry({ kind: "level", name: "Ведущий", fromPoints: 950 });
  const levelId = await idOf(api, "level", "Ведущий");
  await api.saveEntry({ kind: "level", id: levelId, name: "Ведущий", fromPoints: 960 });
  await api.saveEntry({ kind: "grade", name: "Первый" });
  const grade = { kind: "grade", id: await idOf(api, "grade", "Первый"), name: "Первый" } as const;
  await api.saveEntry({ ...grade, expectedLevelId: levelId });
  const { scale } = await api.dictionaries();
  const step = required(scale[0]);
  await api.saveEntry({ kind: "scale", id: step.id, name: "Ноль" });
  const said = await changes(client, BOOKS);
  assert.ok(said.includes("Уровни по навыкам: «Ведущий», порог «950» → «960»"));
  assert.ok(said.includes("Грейды HR: «Первый», ожидаемый уровень «—» → «Ведущий»"));
  assert.equal(said[0], `Шкала оценок: «${step.name}», название «${step.name}» → «Ноль»`);
});

test("a change of a person names the person and the fields", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.saveEntry({ kind: "job", name: "Инженер" });
  const jobTitleId = await idOf(api, "job", "Инженер");
  const { name, teamId } = await client.person.findUniqueOrThrow({ where: { id: WAITING } });
  const rest = { gradeId: null, manualRole: null, teamId };
  await api.savePerson({ personId: WAITING, name, jobTitleId, ...rest });
  assert.deepEqual(await changes(client, "изменён человек"), [
    `${name}, должность «—» → «Инженер»`,
  ]);
});

test("a book tells nothing of a field it does not have", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.saveEntry({ kind: "job", name: "Инженер" });
  const id = await idOf(api, "job", "Инженер");
  await api.saveEntry({ kind: "job", id, name: "Инженер", fromPoints: 400 });
  assert.deepEqual(await changes(client, BOOKS), ["Должности: новое значение «Инженер»"]);
});

test("a role saved under its own name leaves no line", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const roles = await api.roles();
  const { id: roleId, name } = required(roles[0]);
  await api.renameRole({ roleId, name });
  assert.deepEqual(await changes(client, CATALOG), []);
  await api.renameRole({ roleId, name: "Другая" });
  assert.deepEqual(await changes(client, CATALOG), [`роль «${name}» переименована в «Другая»`]);
});

test("a new person and the rights of an administrator are told in words", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const { personId } = await createPerson(client, ADMIN, { name: "Новый Коллега" });
  await api.setAdmin({ personId, isAdmin: true, changesSeen: 0 });
  await api.setAdmin({ personId, isAdmin: false, changesSeen: 1 });
  assert.deepEqual(await changes(client, "изменён человек"), ["Новый Коллега, новый человек"]);
  assert.deepEqual(await changes(client, "изменён доступ"), [
    "Новый Коллега, права администратора «да» → «нет»",
    "Новый Коллега, права администратора «нет» → «да»",
  ]);
});

test("a move on the screen of the team reads as a move on the card, and an empty save as nothing", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const { personId } = await createPerson(client, ADMIN, { name: "Новый Коллега" });
  const from = await client.team.findFirstOrThrow({ where: { name: "Платформа" } });
  await client.person.update({ where: { id: personId }, data: { teamId: from.id } });
  const to = await client.team.findFirstOrThrow({
    where: { name: "Сервисы" },
    include: { members: { select: { id: true } } },
  });
  const memberIds = to.members.map(({ id }) => id);
  const team = { teamId: to.id, name: to.name, leadId: to.leadId };
  const same = { ...team, previousMembers: memberIds, memberIds };
  const created = "Новый Коллега, новый человек";
  await api.saveTeam(same);
  assert.deepEqual(await changes(client, PEOPLE), [created]);
  assert.deepEqual(await changes(client, TEAM), []);
  const joined = [...memberIds, personId];
  await api.saveTeam({ ...same, memberIds: joined });
  const moved = "Новый Коллега, команда «Платформа» → «Сервисы»";
  assert.deepEqual(await changes(client, PEOPLE), [moved, created]);
  assert.deepEqual(await changes(client, TEAM), [], "the team itself is the same");
  await api.saveTeam({ ...same, previousMembers: joined, name: "Опора" });
  const left = "Новый Коллега, команда «Сервисы» → «—»";
  assert.deepEqual(await changes(client, PEOPLE), [left, moved, created]);
  assert.deepEqual(await changes(client, TEAM), ["«Сервисы», название «Сервисы» → «Опора»"]);
});
