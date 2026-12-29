/**
Reads and writes of the roles, their skills and the required marks.
*/
import { TOTAL_WEIGHT } from "../../../src/logic/unified-model.ts";
import { refuseIf } from "../refusal.ts";
import { roleRenames } from "./catalog.ts";
import type { Store } from "./database.ts";

const ONLY_SKILL = `В роли один навык с баллами, он получает все ${String(TOTAL_WEIGHT)}`;

export interface StoredRole {
  readonly id: string;
  readonly name: string;
}

export async function liveRoles(store: Store): Promise<StoredRole[]> {
  return store.role.findMany({
    where: { deletedAt: null },
    orderBy: { position: "asc" },
    select: { id: true, name: true },
  });
}

export async function findRole(
  store: Store,
  id: string,
): Promise<(StoredRole & { readonly minimum: number }) | null> {
  return store.role.findFirst({
    where: { id, deletedAt: null },
    select: { id: true, name: true, minimum: true },
  });
}

/**
The named role wins over the one the person came with. The viewer is left out of what they are shown: a count
with them in it would tell their own role.
*/
export async function roleHolders(store: Store, viewerId?: string): Promise<readonly string[]> {
  const other = viewerId === undefined ? {} : { id: { not: viewerId } };
  const rows = await store.person.findMany({
    where: { isActive: true, deletedAt: null, ...other },
    select: { role: true, manualRole: true },
  });
  return rows.map(({ role, manualRole }) => manualRole ?? role ?? "");
}

export async function addRole(store: Store, name: string, baseId?: string): Promise<void> {
  const { _max } = await store.role.aggregate({ _max: { position: true } });
  const data = { name, position: (_max.position ?? 0) + 1 };
  const { id } = await store.role.create({ data, select: { id: true } });
  if (baseId === undefined) return;
  const rows = await store.roleSkill.findMany({ where: { roleId: baseId } });
  await store.roleSkill.createMany({ data: rows.map((row) => ({ ...row, roleId: id })) });
  const weights = await store.roleSkillWeight.findMany({ where: { roleId: baseId } });
  await store.roleSkillWeight.createMany({ data: weights.map((row) => ({ ...row, roleId: id })) });
}

/**
People follow the new name; reviews and issued results keep the old one.
*/
export async function renameRole(store: Store, role: StoredRole, name: string): Promise<void> {
  const period = await store.period.findFirst({
    where: { closedAt: null },
    select: { id: true, roleRenames: true },
  });
  if (period !== null) {
    const entries = roleRenames.parse(period.roleRenames);
    const original = entries.find((item) => item.id === role.id)?.original ?? role.name;
    const updated = entries.filter((item) => item.id !== role.id);
    updated.push({ id: role.id, original, current: name });
    await store.period.updateMany({
      where: { id: period.id, closedAt: null },
      data: { roleRenames: updated },
    });
  }
  await store.role.update({ where: { id: role.id }, data: { name } });
  await store.person.updateMany({ where: { role: role.name }, data: { role: name } });
  await store.person.updateMany({ where: { manualRole: role.name }, data: { manualRole: name } });
}

/**
Who held a deleted role, and the role they were moved to.
*/
export interface RoleHeld {
  readonly nextId: string;
  readonly named: string[];
  readonly came: string[];
}

/**
Who had the named role goes back to the pick by scores; who came with it stays assessed in another one.
*/
export async function deleteRole(
  store: Store,
  role: StoredRole,
  next: StoredRole,
): Promise<RoleHeld> {
  const select = { id: true } as const;
  const named = await store.person.findMany({ where: { manualRole: role.name }, select });
  const came = await store.person.findMany({ where: { role: role.name }, select });
  await store.role.update({ where: { id: role.id }, data: { deletedAt: new Date() } });
  await store.person.updateMany({ where: { manualRole: role.name }, data: { manualRole: null } });
  await store.person.updateMany({ where: { role: role.name }, data: { role: next.name } });
  return { nextId: next.id, named: named.map(({ id }) => id), came: came.map(({ id }) => id) };
}

/**
People come back with the role, except those who have got another one since.
*/
export async function restoreRole(
  store: Store,
  { id, name }: StoredRole,
  { nextId, named, came }: RoleHeld,
): Promise<void> {
  await store.role.update({ where: { id }, data: { deletedAt: null } });
  await store.person.updateMany({
    where: { id: { in: named }, manualRole: null },
    data: { manualRole: name },
  });
  const next = await store.role.findUnique({ where: { id: nextId }, select: { name: true } });
  if (next === null) return;
  await store.person.updateMany({
    where: { id: { in: came }, role: next.name },
    data: { role: name },
  });
}

export interface StoredNeed {
  readonly skillId: string;
  readonly need: number;
}

export async function needsOf(store: Store, roleId: string): Promise<ReadonlyMap<string, number>> {
  const rows: StoredNeed[] = await store.roleSkill.findMany({ where: { roleId } });
  return new Map(rows.map(({ skillId, need }) => [skillId, need]));
}

export async function needCounts(store: Store): Promise<ReadonlyMap<string, number>> {
  const rows = await store.roleSkill.groupBy({
    by: ["roleId"],
    where: { need: { gt: 0 }, skill: { deletedAt: null } },
    _count: { skillId: true },
  });
  return new Map(rows.map(({ roleId, _count }) => [roleId, _count.skillId]));
}

/**
The new weight is the usual one of the role for this mark, so the other weights keep their shares.
*/
async function weightFor(store: Store, roleId: string, need: number): Promise<number> {
  const same = await store.roleSkill.aggregate({
    where: { roleId, need, weight: { gt: 0 } },
    _avg: { weight: true },
  });
  if (same._avg.weight !== null) return same._avg.weight;
  const all = await store.roleSkill.aggregate({
    where: { roleId, weight: { gt: 0 } },
    _sum: { weight: true, need: true },
  });
  const { weight, need: needs } = all._sum;
  return weight === null || needs === null || needs === 0 ? need : (weight * need) / needs;
}

interface WeightedNeed extends StoredNeed {
  readonly roleId: string;
  readonly weight: number;
}

async function rememberWeight(store: Store, row: WeightedNeed): Promise<void> {
  const { roleId, skillId, need, weight } = row;
  if (need === 0) return;
  const key = { roleId, skillId, need };
  await store.roleSkillWeight.upsert({
    where: { roleId_skillId_need: key },
    create: { ...key, weight },
    update: { weight },
  });
}

async function recalledWeight(
  store: Store,
  key: StoredNeed & { readonly roleId: string },
): Promise<number> {
  if (key.need === 0) return 0;
  const saved = await store.roleSkillWeight.findUnique({ where: { roleId_skillId_need: key } });
  if (saved !== null) return saved.weight;
  const weight = await weightFor(store, key.roleId, key.need);
  await rememberWeight(store, { ...key, weight });
  return weight;
}

/**
Gives a skill its points out of 1000. The stored weights are shares, so only the share of this skill
changes: the rest keep their proportions and take or give what is left.
*/
export async function writePoints(
  store: Store,
  { roleId, skillId, points }: { roleId: string; skillId: string; points: number },
): Promise<void> {
  const key = { roleId_skillId: { roleId, skillId } };
  const row = await store.roleSkill.findUniqueOrThrow({ where: key });
  const others = await store.roleSkill.aggregate({
    where: { roleId, skillId: { not: skillId }, skill: { deletedAt: null } },
    _sum: { weight: true },
  });
  const rest = others._sum.weight ?? 0;
  refuseIf(rest === 0 && points !== TOTAL_WEIGHT, ONLY_SKILL);
  const weight = rest === 0 ? points : (points * rest) / (TOTAL_WEIGHT - points);
  await rememberWeight(store, { ...row, weight });
  await store.roleSkill.update({ where: key, data: { weight } });
}

export async function writeNeed(
  store: Store,
  roleId: string,
  { skillId, need }: StoredNeed,
): Promise<void> {
  const key = { roleId_skillId: { roleId, skillId } };
  const now = await store.roleSkill.findUnique({ where: key });
  if (now?.need === need) return;
  if (now !== null) await rememberWeight(store, now);
  const weight = await recalledWeight(store, { roleId, skillId, need });
  const create = { roleId, skillId, need, weight };
  await store.roleSkill.upsert({ where: key, create, update: { need, weight } });
}
