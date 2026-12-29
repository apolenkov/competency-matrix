/**
What people have added for themselves, waiting for an administrator: it becomes a skill of the catalogue,
for the next period on, or stays personal. The mark of the person is not shown here.
*/
import type { Viewer } from "../../../src/logic/review/access.ts";
import type { Promotion, ShownSkill, SuggestionQueue } from "../../contract/personal.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { Refusal, refuseIf } from "../refusal.ts";
import { BOOKS } from "../store/books.ts";
import type { Store } from "../store/database.ts";
import { writeDecision } from "../store/journal.ts";
import {
  decidePersonal,
  lockPersonal,
  type NamedPersonal,
  nameKey,
  personalExcept,
} from "../store/personal.ts";
import { liveRoles, type StoredRole, writeNeed } from "../store/roles.ts";
import { addSkill, liveSkillRows } from "../store/skills.ts";
import { onCatalog } from "./catalog-work.ts";
import { heldBackFrom } from "./held-back.ts";
import { refuseWrong } from "./skill-actions.ts";

interface Waiting extends NamedPersonal {
  readonly similar: number;
}

/**
Nobody decides about their own skill, as nobody rates themselves or changes their own rights.
*/
async function waitingFor(store: Store, viewer: Viewer): Promise<Waiting[]> {
  const { personIds } = await heldBackFrom(store, viewer);
  const rows = await personalExcept(store, personIds);
  return rows
    .filter(({ decision, personId }) => decision === "PROPOSED" && personId !== viewer.personId)
    .map((row) => ({ ...row, similar: similarTo(row, rows) }));
}

function similarTo(row: NamedPersonal, rows: readonly NamedPersonal[]): number {
  const key = nameKey(row.name);
  return rows.filter(({ personId, name }) => personId !== row.personId && nameKey(name) === key)
    .length;
}

export function suggestionQueue(client: PrismaClient, viewer: Viewer): Promise<SuggestionQueue> {
  return onCatalog(client, viewer, async (store) => {
    const waiting = await waitingFor(store, viewer);
    const topics = await BOOKS.stage.rows(store);
    return {
      suggestions: waiting.map(({ id, name, about, similar, person }) => ({
        id,
        name,
        about,
        similar,
        author: person.name,
      })),
      topics: topics.map(({ id, name }) => ({ id, name })),
      roles: await liveRoles(store),
    };
  });
}

/**
The decision is about the words the administrator has read: changed ones have to be read again.
*/
async function takeWaiting(
  store: Store,
  viewer: Viewer,
  { id, name, about }: ShownSkill,
): Promise<Waiting> {
  await lockPersonal(store, id);
  const waiting = await waitingFor(store, viewer);
  const row = waiting.find((each) => each.id === id);
  if (row === undefined) throw new Refusal("Такого предложения нет или о нём уже решили");
  const isChanged = row.name !== name || row.about !== about;
  refuseIf(isChanged, "Сотрудник изменил навык, проверьте ещё раз");
  return row;
}

async function rolesOf(store: Store, roleIds: readonly string[]): Promise<StoredRole[]> {
  const wanted = new Set(roleIds);
  refuseIf(wanted.size === 0, "Выберите хотя бы одну роль");
  const roles = await liveRoles(store);
  const chosen = roles.filter(({ id }) => wanted.has(id));
  refuseIf(chosen.length !== wanted.size, "Такой роли нет");
  return chosen;
}

async function refuseSame(store: Store, name: string): Promise<void> {
  const skills = await liveSkillRows(store);
  const isTaken = skills.some((skill) => nameKey(skill.name) === nameKey(name));
  refuseIf(isTaken, "Такой навык уже есть");
}

export type PromotionInput = Promotion & ShownSkill;

export function promoteSkill(
  client: PrismaClient,
  viewer: Viewer,
  { topicId, roleIds, need, ...shown }: PromotionInput,
): Promise<void> {
  const actorId = viewer.personId;
  return onCatalog(client, viewer, async (store) => {
    const { id, name, about } = await takeWaiting(store, viewer, shown);
    // The questionnaire takes only skills with a weight, and the mark 0 gives none.
    refuseIf(need === 0, "С нужной оценкой 0 навык не попадёт в анкету. Выберите от 1 до 3");
    const roles = await rolesOf(store, roleIds);
    const skill = { name, about, stageId: topicId };
    await refuseSame(store, name);
    await refuseWrong(store, skill);
    const skillId = await addSkill(store, skill);
    for (const role of roles) await writeNeed(store, role.id, { skillId, need });
    await decidePersonal(store, id, { decidedById: actorId, sharedSkillId: skillId });
    const named = roles.map((role) => `«${role.name}»`).join(", ");
    const subject = `новый навык «${name}» из предложенных, роли ${named}: нужная оценка ${String(need)}`;
    await writeDecision(store, { actorId, action: "CHANGE_CATALOG", subject });
  });
}

export function keepSkillPersonal(
  client: PrismaClient,
  viewer: Viewer,
  shown: ShownSkill,
): Promise<void> {
  const actorId = viewer.personId;
  return onCatalog(client, viewer, async (store) => {
    const { id, name, personId: targetId } = await takeWaiting(store, viewer, shown);
    await decidePersonal(store, id, { decidedById: actorId });
    const subject = `«${name}» оставлен личным`;
    await writeDecision(store, { actorId, action: "CHANGE_PERSONAL_SKILL", targetId, subject });
  });
}
