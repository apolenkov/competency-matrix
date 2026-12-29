import type { Viewer } from "../../../src/logic/review/access.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { refuseIf } from "../refusal.ts";
import { changeLine } from "../review/wording.ts";
import { BOOKS } from "../store/books.ts";
import type { Store } from "../store/database.ts";
import { ABOUT_CHANGED, changedPart, writeDecision } from "../store/journal.ts";
import {
  addSkill,
  findSkill,
  isSkillNameTaken,
  setSkillDeleted,
  type StoredSkill,
  writeSkill,
} from "../store/skills.ts";
import { addTrash } from "../store/trash.ts";
import { onCatalog } from "./catalog-work.ts";

export interface SkillInput {
  /**
  Absent for a new skill.
  */
  readonly skillId?: string | undefined;
  readonly name: string;
  readonly about: string;
  readonly stageId: string;
}

async function skillOf(store: Store, skillId: string): Promise<StoredSkill> {
  const skill = await findSkill(store, skillId);
  refuseIf(skill === null, "Такого навыка нет");
  return skill ?? { id: skillId, name: "", about: "", stageId: "" };
}

export async function refuseWrong(
  store: Store,
  { skillId, name, stageId }: SkillInput,
): Promise<void> {
  refuseIf(name === "", "Введите название навыка");
  refuseIf(await isSkillNameTaken(store, name, skillId), "Такой навык уже есть");
  const stages = await BOOKS.stage.rows(store);
  refuseIf(
    stages.every(({ id }) => id !== stageId),
    "Такого этапа нет",
  );
}

/**
What the change does to the skill, in words; empty when it changes nothing.
*/
async function changeOf(
  store: Store,
  before: StoredSkill,
  after: Omit<StoredSkill, "id">,
): Promise<string> {
  const stages = await BOOKS.stage.rows(store);
  const nameOf = (id: string): string => stages.find((stage) => stage.id === id)?.name ?? "";
  return changeLine([
    changedPart("название", before.name, after.name),
    changedPart("тема", nameOf(before.stageId), nameOf(after.stageId)),
    before.about === after.about ? null : ABOUT_CHANGED,
  ]);
}

/**
Writes the skill and tells the journal what has changed; empty when nothing has.
*/
async function writeChange(
  store: Store,
  skillId: string | undefined,
  skill: Omit<StoredSkill, "id">,
): Promise<string> {
  if (skillId === undefined) {
    await addSkill(store, skill);
    return `новый навык «${skill.name}»`;
  }
  const before = await skillOf(store, skillId);
  const change = await changeOf(store, before, skill);
  await writeSkill(store, skillId, skill);
  return change === "" ? "" : `навык «${before.name}»: ${change}`;
}

export function saveSkill(client: PrismaClient, viewer: Viewer, input: SkillInput): Promise<void> {
  const { skillId, about, stageId } = input;
  const name = input.name.trim();
  return onCatalog(client, viewer, async (store) => {
    if (skillId !== undefined) await skillOf(store, skillId);
    await refuseWrong(store, { ...input, name });
    const subject = await writeChange(store, skillId, { name, about: about.trim(), stageId });
    if (subject === "") return;
    await writeDecision(store, { actorId: viewer.personId, action: "CHANGE_CATALOG", subject });
  });
}

export function removeSkill(client: PrismaClient, viewer: Viewer, skillId: string): Promise<void> {
  return onCatalog(client, viewer, async (store) => {
    const { name } = await skillOf(store, skillId);
    await setSkillDeleted(store, skillId, new Date());
    const actorId = viewer.personId;
    await addTrash(store, { kind: "skill", refId: skillId, name, data: {}, actorId });
    await writeDecision(store, { actorId, action: "DELETE_ENTRY", subject: `навык «${name}»` });
  });
}
