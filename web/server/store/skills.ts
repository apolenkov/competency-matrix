import type { Store } from "./database.ts";

export interface StoredSkill {
  readonly id: string;
  readonly name: string;
  readonly about: string;
  readonly stageId: string;
}

const SKILL = { id: true, name: true, about: true, stageId: true } as const;

export async function liveSkillRows(store: Store): Promise<StoredSkill[]> {
  return store.skill.findMany({
    where: { deletedAt: null },
    orderBy: { position: "asc" },
    select: SKILL,
  });
}

export async function findSkill(store: Store, id: string): Promise<StoredSkill | null> {
  return store.skill.findFirst({ where: { id, deletedAt: null }, select: SKILL });
}

export async function isSkillNameTaken(
  store: Store,
  name: string,
  skillId?: string,
): Promise<boolean> {
  const where = { name, deletedAt: null, ...(skillId !== undefined && { id: { not: skillId } }) };
  return (await store.skill.count({ where })) > 0;
}

/**
Gives the id of the new skill.
*/
export async function addSkill(store: Store, skill: Omit<StoredSkill, "id">): Promise<string> {
  const { _max } = await store.skill.aggregate({ _max: { position: true } });
  const data = { ...skill, position: (_max.position ?? 0) + 1 };
  const { id } = await store.skill.create({ data, select: { id: true } });
  return id;
}

export async function writeSkill(
  store: Store,
  id: string,
  skill: Omit<StoredSkill, "id">,
): Promise<void> {
  await store.skill.update({ where: { id }, data: skill });
}

export async function isStageGone(store: Store, skillId: string): Promise<boolean> {
  return (
    (await store.skill.count({ where: { id: skillId, stage: { deletedAt: { not: null } } } })) > 0
  );
}

export async function setSkillDeleted(
  store: Store,
  id: string,
  deletedAt: Date | null,
): Promise<void> {
  await store.skill.update({ where: { id }, data: { deletedAt } });
}
