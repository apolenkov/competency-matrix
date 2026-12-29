import type { Viewer } from "../../../src/logic/review/access.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { refuseIf } from "../refusal.ts";
import type { Store } from "../store/database.ts";
import { writeDecision } from "../store/journal.ts";
import {
  addRole,
  deleteRole,
  findRole,
  liveRoles,
  needsOf,
  renameRole,
  type StoredNeed,
  type StoredRole,
  writeNeed,
  writePoints,
} from "../store/roles.ts";
import { findSkill } from "../store/skills.ts";
import { addTrash } from "../store/trash.ts";
import { onCatalog } from "./catalog-work.ts";

const NO_ROLE = "Такой роли нет";

async function roleOf(store: Store, roleId: string): Promise<StoredRole> {
  const role = await findRole(store, roleId);
  refuseIf(role === null, NO_ROLE);
  return role ?? { id: roleId, name: "" };
}

async function refuseName(store: Store, name: string, roleId?: string): Promise<void> {
  refuseIf(name === "", "Введите название роли");
  const roles = await liveRoles(store);
  const isTaken = roles.some((role) => role.name === name && role.id !== roleId);
  refuseIf(isTaken, "Такая роль уже есть");
}

async function note(store: Store, viewer: Viewer, subject: string): Promise<void> {
  await writeDecision(store, { actorId: viewer.personId, action: "CHANGE_CATALOG", subject });
}

export function createRole(
  client: PrismaClient,
  viewer: Viewer,
  input: { readonly name: string; readonly baseId?: string | undefined },
): Promise<void> {
  const name = input.name.trim();
  return onCatalog(client, viewer, async (store) => {
    await refuseName(store, name);
    if (input.baseId !== undefined) await roleOf(store, input.baseId);
    await addRole(store, name, input.baseId);
    await note(store, viewer, `новая роль «${name}»`);
  });
}

export function changeRoleName(
  client: PrismaClient,
  viewer: Viewer,
  input: { readonly roleId: string; readonly name: string },
): Promise<void> {
  const name = input.name.trim();
  return onCatalog(client, viewer, async (store) => {
    const role = await roleOf(store, input.roleId);
    await refuseName(store, name, role.id);
    if (role.name === name) return;
    await renameRole(store, role, name);
    await note(store, viewer, `роль «${role.name}» переименована в «${name}»`);
  });
}

export function removeRole(client: PrismaClient, viewer: Viewer, roleId: string): Promise<void> {
  return onCatalog(client, viewer, async (store) => {
    const role = await roleOf(store, roleId);
    const roles = await liveRoles(store);
    const next = roles.find(({ id }) => id !== role.id);
    refuseIf(next === undefined, "Последнюю роль удалить нельзя");
    const held = await deleteRole(store, role, next ?? role);
    const actorId = viewer.personId;
    const { id, name } = role;
    await addTrash(store, { kind: "role", refId: id, name, data: { ...held }, actorId });
    await writeDecision(store, { actorId, action: "DELETE_ENTRY", subject: `роль «${name}»` });
  });
}

export function setNeed(
  client: PrismaClient,
  viewer: Viewer,
  { roleId, ...need }: StoredNeed & { readonly roleId: string },
): Promise<void> {
  return onCatalog(client, viewer, async (store) => {
    const role = await roleOf(store, roleId);
    const skill = await findSkill(store, need.skillId);
    refuseIf(skill === null, "Такого навыка нет");
    const needs = await needsOf(store, role.id);
    const before = needs.get(need.skillId) ?? 0;
    if (before === need.need) return;
    await writeNeed(store, role.id, need);
    const what = `роль «${role.name}», навык «${skill?.name ?? ""}»`;
    await note(store, viewer, `${what}: нужная оценка ${String(before)} → ${String(need.need)}`);
  });
}

/**
The points of one skill in the role; the sum of the role stays at 1000 and the running period keeps its own.
*/
export function setPoints(
  client: PrismaClient,
  viewer: Viewer,
  input: { readonly roleId: string; readonly skillId: string; readonly points: number },
): Promise<void> {
  return onCatalog(client, viewer, async (store) => {
    const role = await roleOf(store, input.roleId);
    const skill = await findSkill(store, input.skillId);
    refuseIf(skill === null, "Такого навыка нет");
    const needs = await needsOf(store, role.id);
    refuseIf((needs.get(input.skillId) ?? 0) === 0, "Сначала отметьте нужную оценку навыка");
    await writePoints(store, { ...input, roleId: role.id });
    const what = `роль «${role.name}», навык «${skill?.name ?? ""}»`;
    await note(store, viewer, `${what}: баллов из 1000 теперь ${String(input.points)}`);
  });
}

export function setRoleMinimum(
  client: PrismaClient,
  viewer: Viewer,
  input: { readonly roleId: string; readonly minimum: string },
): Promise<void> {
  return onCatalog(client, viewer, async (store) => {
    const minimum = Number(input.minimum);
    refuseIf(!/^(?:[0-9]{1,2}|100)$/u.test(input.minimum), "Введите целое число от 0 до 100");
    const role = await findRole(store, input.roleId);
    refuseIf(role === null, NO_ROLE);
    if (role === null || role.minimum === minimum) return;
    await store.role.update({ where: { id: role.id }, data: { minimum } });
    const change = `${String(role.minimum)} % → ${String(minimum)} %`;
    await note(store, viewer, `роль «${role.name}», минимум соответствия: ${change}`);
  });
}
