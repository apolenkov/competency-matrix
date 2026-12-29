import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { changeRoleName } from "../admin/role-actions.ts";
import { ADMIN, TALKING, training, WAITING } from "../review/blind.fixtures.ts";
import { readCatalog } from "../store/catalog.ts";
import { lockCatalog } from "../store/catalog-seed.ts";
import { peopleList } from "./people-list.ts";

const manualRole = "Новая роль";
type Client = Awaited<ReturnType<typeof training>>;
async function check(client: Client) {
  const { rows } = await peopleList(client, ADMIN);
  const { roles } = required(rows.find((row) => row.personId === TALKING));
  const matches = roles.filter((role) => role.name === manualRole);
  assert.deepEqual(
    matches.map((role) => [role.name, role.level, role.reason]),
    [[manualRole, null, "нет в каталоге этой оценки"]],
  );
}
for (const variant of ["absent", "missing weights", "zero weights"]) {
  test("manual role " + variant, async (t) => {
    const client = await training(t);
    await client.person.update({ where: { id: TALKING }, data: { manualRole } });
    const period = await client.period.findFirstOrThrow({ where: { closedAt: null } });
    const catalog = readCatalog(period.catalog);
    if (variant !== "absent") catalog.roles.push(manualRole);
    if (variant === "zero weights") for (const skill of catalog.skills) skill.weights.push(0);
    await client.period.update({ where: { id: period.id }, data: { catalog } });
    await check(client);
  });
}
const OLD = "Каталогизатор";

async function rolesOf(client: Client, personId: string) {
  const { rows } = await peopleList(client, ADMIN);
  return required(rows.find((row) => row.personId === personId)).roles;
}
async function renameTwice(client: Client): Promise<void> {
  const { id: roleId } = await client.role.findFirstOrThrow({ where: { name: OLD } });
  for (const name of ["Промежуточная", manualRole])
    await changeRoleName(client, ADMIN, { roleId, name });
}
async function named(t: Parameters<typeof training>[0], personId: string): Promise<Client> {
  const client = await training(t);
  await client.$transaction(lockCatalog);
  await client.person.update({ where: { id: personId }, data: { manualRole: OLD } });
  return client;
}

test("a manual role renamed under an open period keeps its points and level", async (t) => {
  const client = await named(t, TALKING);
  const earlier = await rolesOf(client, TALKING);
  const before = required(earlier.find((role) => role.name === OLD));
  assert.notEqual(before.level, null);
  await renameTwice(client);
  const roles = await rolesOf(client, TALKING);
  assert.deepEqual(
    roles.filter((role) => role.name === manualRole || role.name === OLD),
    [{ ...before, name: manualRole }],
  );
});

test("before the lead answers a renamed manual role waits for the lead", async (t) => {
  const client = await named(t, WAITING);
  await renameTwice(client);
  const roles = await rolesOf(client, WAITING);
  const { role } = await client.review.findFirstOrThrow({
    where: { personId: WAITING, period: { closedAt: null } },
  });
  assert.deepEqual(
    roles.map((entry) => [entry.name, entry.level, entry.reason]),
    [
      [role, null, "ждёт оценки лида"],
      [manualRole, null, "ждёт оценки лида"],
    ],
  );
});
