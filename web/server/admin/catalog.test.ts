// Roles and skills: what the administrator changes, what a period takes and what comes back.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { ADMIN, refusal, TALKING, training } from "../review/blind.fixtures.ts";
import { lockCatalog } from "../store/catalog-seed.ts";
import { storedCatalog } from "../store/stored-catalog.ts";

type Client = Awaited<ReturnType<typeof training>>;
type Catalog = Awaited<ReturnType<typeof storedCatalog>>;

function catalogOf(client: Client): Promise<Catalog> {
  return client.$transaction((store) => storedCatalog(store));
}

function sums({ roles, skills }: Catalog): number[] {
  return roles.map((_, role) =>
    skills.reduce((total, { weights }) => total + (weights[role] ?? 0), 0),
  );
}

async function firstRole(client: Client): Promise<{ id: string; name: string }> {
  const [role] = await callerOf(client, ADMIN).roles();
  return required(role);
}

test("the database catalogue starts equal to data/ and keeps 1000 points in every role", async (t) => {
  const client = await training(t);
  const catalog = await catalogOf(client);
  const review = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  const files = review.catalog as unknown as Catalog;
  assert.deepEqual(catalog.skills, files.skills);
  assert.deepEqual(catalog.thresholds, files.thresholds);
  assert.deepEqual(new Set(sums(catalog)), new Set([1000]));
});

test("a required mark moves the weights of the next period only", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const { id: roleId } = await firstRole(client);
  const before = await client.period.findMany({ orderBy: { code: "asc" } });
  const stage = await client.stage.findFirstOrThrow();
  await api.saveSkill({ name: "Bind a book", about: "", stageId: stage.id });
  const view = await api.role({ roleId });
  const skills = view.topics.flatMap((topic) => topic.skills);
  const skill = required(skills.find(({ need }) => need === 0));
  await api.setNeed({ roleId, skillId: skill.id, need: 3 });
  const catalog = await catalogOf(client);
  assert.ok((catalog.skills.find(({ id }) => id === skill.id)?.weights[0] ?? 0) > 0);
  assert.deepEqual(new Set(sums(catalog)), new Set([1000]));
  assert.deepEqual(await client.period.findMany({ orderBy: { code: "asc" } }), before);
  const events = await client.auditEvent.findMany({ where: { action: "CHANGE_CATALOG" } });
  assert.match(events.at(-1)?.subject ?? "", /нужная оценка 0 → 3$/u);
});

test("a new skill and a new role appear; a deleted skill and role come back", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const { id: roleId, name } = await firstRole(client);
  const view = await api.role({ roleId });
  const stageId = required(view.topics[0]?.id);
  await api.saveSkill({ name: "Новый навык проверки", about: "", stageId });
  await api.createRole({ name: "Проверочная роль", baseId: roleId });
  const added = await api.roles();
  assert.ok(added.some((role) => role.name === "Проверочная роль"));
  const skill = await client.skill.findFirstOrThrow({ where: { name: "Новый навык проверки" } });
  await api.deleteSkill({ skillId: skill.id });
  await api.deleteRole({ roleId });
  const without = await catalogOf(client);
  assert.ok(!without.roles.includes(name));
  assert.ok(without.skills.every(({ id }) => id !== skill.id));
  assert.equal(await client.person.count({ where: { role: name } }), 0);
  const deleted = await api.trash();
  for (const { id } of deleted) await api.restore({ trashId: id });
  const back = await catalogOf(client);
  assert.ok(back.roles.includes(name));
  assert.ok(back.skills.some(({ id }) => id === skill.id));
  assert.deepEqual(await api.trash(), []);
});

test("a role keeps its new name for people, and a taken or empty name is refused", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const { id: roleId, name } = await firstRole(client);
  const holders = await client.person.count({ where: { role: name } });
  await api.renameRole({ roleId, name: "Интерфейсы" });
  assert.equal(await client.person.count({ where: { role: "Интерфейсы" } }), holders);
  assert.equal(await refusal(api.createRole({ name: "Интерфейсы" })), "Такая роль уже есть");
  assert.equal(await refusal(api.createRole({ name: " " })), "Введите название роли");
});

test("a period does not open while a held role asks for nothing", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const period = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  await api.closePeriod({ periodId: period.id });
  await api.createRole({ name: "Пустая" });
  // The same words whoever holds the role: they would tell the administrator their own one.
  for (const id of [ADMIN.personId, TALKING]) {
    await client.person.update({ where: { id }, data: { manualRole: "Пустая" } });
    assert.equal(
      await refusal(api.openPeriod()),
      "Есть люди с ролью без отмеченных навыков. Отметьте навыки в разделе «Навыки»",
    );
    await client.person.update({ where: { id }, data: { manualRole: null } });
  }
});

test("new points of a skill keep the role at 1000 and wait for the next period", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const roles = await api.roles();
  const { id: roleId } = required(roles.find(({ name }) => name === "Каталогизатор"));
  const skillsOf = async () => {
    const { topics } = await api.role({ roleId });
    return topics.flatMap(({ skills }) => skills);
  };
  const sumOf = (rows: Awaited<ReturnType<typeof skillsOf>>) =>
    rows.reduce((sum, { points }) => sum + points, 0);
  const periods = await client.period.findMany({ orderBy: { code: "asc" } });
  const before = await skillsOf();
  assert.equal(sumOf(before), 1000);
  const { id: skillId, points: initial } = required(before.find(({ id }) => id === "demo-01"));
  for (const points of [100, 0, initial]) {
    await api.setPoints({ roleId, skillId, points });
    const after = await skillsOf();
    assert.equal(after.find(({ id }) => id === skillId)?.points, points);
    assert.equal(sumOf(after), 1000);
  }
  assert.deepEqual(await skillsOf(), before);
  assert.deepEqual(await client.period.findMany({ orderBy: { code: "asc" } }), periods);
  await api.setNeed({ roleId, skillId, need: 0 });
  assert.match(
    await refusal(api.setPoints({ roleId, skillId, points: 5 })),
    /Сначала отметьте нужную оценку/u,
  );
});

test("the only skill with points of a role keeps all of them, with no word of another share", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.createRole({ name: "Роль с одним навыком" });
  const roles = await api.roles();
  const { id: roleId } = required(roles.find(({ name }) => name === "Роль с одним навыком"));
  const view = await api.role({ roleId });
  const { id: skillId } = required(view.topics[0]?.skills[0]);
  await api.setNeed({ roleId, skillId, need: 2 });
  const stored = () => client.roleSkill.findMany({ where: { roleId } });
  const before = await stored();
  const events = await client.auditEvent.count();
  const half = api.setPoints({ roleId, skillId, points: 500 });
  assert.equal(await refusal(half), "В роли один навык с баллами, он получает все 1000");
  assert.deepEqual(await stored(), before);
  assert.equal(await client.auditEvent.count(), events);
});

test("only the next period takes the new minimum", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const { id: roleId } = await firstRole(client);
  const periods = () => client.period.findMany({ orderBy: { code: "asc" } });
  const before = await periods();
  const initial = await api.role({ roleId });
  assert.equal(initial.minimum, 40);
  const set = (minimum: string) => api.setRoleMinimum({ roleId, minimum });
  for (const invalid of ["101", "-1", "1.5", ""]) {
    assert.match(await refusal(set(invalid)), /целое число от 0 до 100/u);
  }
  await set("0");
  await set("100");
  const edited = await api.role({ roleId });
  assert.equal(edited.minimum, 100);
  assert.deepEqual(await periods(), before);
  const events = await client.auditEvent.findMany({ where: { action: "CHANGE_CATALOG" } });
  assert.ok(events.some((event) => event.subject?.includes("40 % → 0 %")));
  await api.closePeriod({ periodId: required(before.find((p) => p.closedAt === null)).id });
  await api.openPeriod();
  const after = await periods();
  const next = required(after.at(-1)).catalog as unknown as Catalog;
  assert.deepEqual(next.roleMinimums?.slice(0, 2), [100, 40]);
});

for (const steps of [[2], [0], [2, 1, 0, 2], [1, "neighbor"]] as const) {
  test(`returning to need 3 restores its weight after ${steps.join(", ")}`, async (t) => {
    const client = await training(t);
    const api = callerOf(client, ADMIN);
    await firstRole(client);
    const before = await client.roleSkill.findFirstOrThrow({
      where: { need: 3, weight: { gt: 0 } },
    });
    const { roleId, skillId } = before;
    const neighbor = await client.roleSkill.findFirstOrThrow({
      where: { roleId, skillId: { not: skillId }, need: 3 },
    });
    for (const step of steps) {
      await api.setNeed(
        step === "neighbor"
          ? { roleId, skillId: neighbor.skillId, need: 0 }
          : { roleId, skillId, need: step },
      );
    }
    await api.setNeed({ roleId, skillId, need: 3 });
    const after = await client.roleSkill.findUniqueOrThrow({
      where: { roleId_skillId: { roleId, skillId } },
    });
    assert.equal(after.weight, before.weight);
  });
}

test("returning to a stage requirement restores its zero weight", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await firstRole(client);
  const { roleId, skillId } = await client.roleSkill.findFirstOrThrow({
    where: { need: 3, skill: { stage: { name: "Library" } } },
  });
  const need = 2;
  await client.roleSkill.updateMany({ where: { roleId, skillId }, data: { need, weight: 0 } });
  await client.roleSkillWeight.create({ data: { roleId, skillId, need, weight: 0 } });
  const where = { roleId_skillId: { roleId, skillId } };
  await api.setNeed({ roleId, skillId, need: 3 });
  const changed = await client.roleSkill.findUniqueOrThrow({ where });
  assert.ok(changed.weight > 0);
  await api.setNeed({ roleId, skillId, need });
  const restored = await client.roleSkill.findUniqueOrThrow({ where });
  assert.equal(restored.weight, 0);
});

test("a copied role keeps earlier weights through removal and restoration", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await firstRole(client);
  const before = await client.roleSkill.findFirstOrThrow({ where: { need: 3, weight: { gt: 0 } } });
  const { skillId } = before;
  const periods = await client.period.findMany({ orderBy: { code: "asc" } });
  await api.setNeed({ roleId: before.roleId, skillId, need: 0 });
  const name = "Роль с историей";
  await api.createRole({ name, baseId: before.roleId });
  const roles = await api.roles();
  const roleId = required(roles.find((role) => role.name === name)).id;
  await api.deleteSkill({ skillId });
  await api.deleteRole({ roleId });
  const deleted = await api.trash();
  for (const { id } of deleted) await api.restore({ trashId: id });
  await api.setNeed({ roleId, skillId, need: 3 });
  const where = { roleId_skillId: { roleId, skillId } };
  const restored = await client.roleSkill.findUniqueOrThrow({ where });
  assert.equal(restored.weight, before.weight);
  const original = { roleId: before.roleId, skillId, need: 0, weight: 0 };
  assert.equal(await client.roleSkill.count({ where: original }), 1);
  assert.deepEqual(await client.period.findMany({ orderBy: { code: "asc" } }), periods);
});

test("two concurrent changes keep every weight through another catalogue lock", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await firstRole(client);
  const before = await client.roleSkill.findFirstOrThrow({ where: { need: 3, weight: { gt: 0 } } });
  const { roleId, skillId } = before;
  const pair = { roleId, skillId };
  const where = { roleId_skillId: pair };
  await Promise.all([api.setNeed({ ...pair, need: 1 }), api.setNeed({ ...pair, need: 2 })]);
  const changed = await client.roleSkill.findUniqueOrThrow({ where });
  assert.ok(changed.need === 1 || changed.need === 2);
  const history = () => client.roleSkillWeight.findMany({ where: pair, orderBy: { need: "asc" } });
  const saved = await history();
  assert.deepEqual(
    saved.map(({ need }) => need),
    [1, 2, 3],
  );
  assert.ok(saved.some((row) => row.need === changed.need && row.weight === changed.weight));
  await client.$transaction((store) => lockCatalog(store));
  assert.deepEqual(await client.roleSkill.findUniqueOrThrow({ where }), changed);
  assert.deepEqual(await history(), saved);
  await api.setNeed({ ...pair, need: 3 });
  assert.deepEqual(await client.roleSkill.findUniqueOrThrow({ where }), before);
});
