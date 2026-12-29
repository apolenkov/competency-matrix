/**
A person's own list of skills. The owner always comes from the session, and neither the sending of the
self-rating nor the end of the period closes the list: it changes no score.
*/
import type { Viewer } from "../../../src/logic/review/access.ts";
import type { PersonalDraft, PersonalSkill } from "../../contract/personal.ts";
import { RATINGS } from "../../contract/sheet.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { Refusal, refuseIf } from "../refusal.ts";
import { inTransaction, type Store } from "../store/database.ts";
import { writeDecision } from "../store/journal.ts";
import { lockPerson } from "../store/people.ts";
import { latestSheet } from "../store/periods.ts";
import {
  addPersonal,
  findPersonal,
  type FoundPersonal,
  lockPersonal,
  nameKey,
  personalOf,
  writePersonal,
} from "../store/personal.ts";

const NO_SKILL = "Такого навыка нет";
const LONGEST_NAME = 200;

/**
A skill leaves the list when the questionnaire brings it: the one made common, and anybody's of the same name.
The row itself stays.
*/
export async function ownSkills(store: Store, viewer: Viewer): Promise<PersonalSkill[]> {
  const sheet = await latestSheet(store);
  const asked = new Set(sheet.map(({ id }) => id));
  const names = new Set(sheet.map(({ name }) => nameKey(name)));
  const rows = await personalOf(store, viewer.personId);
  return rows
    .filter(({ sharedSkillId }) => sharedSkillId === null || !asked.has(sharedSkillId))
    .filter(({ name }) => !names.has(nameKey(name)))
    .map(({ id, name, about, value }) => ({
      id,
      name,
      about,
      value: RATINGS.find((mark) => mark === value) ?? null,
    }));
}

interface Work {
  readonly store: Store;
  readonly personId: string;
}

function asOwner(
  client: PrismaClient,
  viewer: Viewer,
  work: (context: Work) => Promise<string | null>,
): Promise<void> {
  const { personId } = viewer;
  return inTransaction(client, async (store) => {
    // Two windows of one person must not add the same name twice.
    await lockPerson(store, personId);
    const subject = await work({ store, personId });
    if (subject === null) return;
    await writeDecision(store, { actorId: personId, action: "CHANGE_PERSONAL_SKILL", subject });
  });
}

async function rowOf(
  { store, personId }: Work,
  id: string,
  isRemoved: boolean,
): Promise<FoundPersonal> {
  // An administrator may be deciding about this very skill: the answer comes first, then the change.
  await lockPersonal(store, id);
  const row = await findPersonal(store, personId, id);
  if (row === null || (row.deletedAt !== null) !== isRemoved) throw new Refusal(NO_SKILL);
  return row;
}

async function refuseTaken({ store, personId }: Work, name: string): Promise<void> {
  const key = nameKey(name);
  const own = await personalOf(store, personId);
  refuseIf(
    own.some((row) => nameKey(row.name) === key),
    "У вас уже есть навык с таким названием",
  );
  const sheet = await latestSheet(store);
  refuseIf(
    sheet.some((skill) => nameKey(skill.name) === key),
    "Такой навык уже есть в анкете",
  );
}

function cleaned({ name, about, value }: PersonalDraft): PersonalDraft {
  const title = name.trim();
  refuseIf(title === "", "Введите название навыка");
  refuseIf(title.length > LONGEST_NAME, `Название длиннее ${String(LONGEST_NAME)} знаков`);
  return { name: title, about: about.trim(), value };
}

export function addOwnSkill(
  client: PrismaClient,
  viewer: Viewer,
  input: PersonalDraft,
): Promise<void> {
  return asOwner(client, viewer, async (work) => {
    const draft = cleaned(input);
    await refuseTaken(work, draft.name);
    await addPersonal(work.store, work.personId, draft);
    return `добавлен «${draft.name}»`;
  });
}

export function editOwnSkill(
  client: PrismaClient,
  viewer: Viewer,
  { id, ...input }: PersonalDraft & { readonly id: string },
): Promise<void> {
  return asOwner(client, viewer, async (work) => {
    const row = await rowOf(work, id, false);
    const { name, about, value } = cleaned(input);
    // The questionnaire brings the skill under the name made common, unless the catalogue has lost it since.
    refuseIf(
      row.sharedSkill?.deletedAt === null && name !== row.name,
      "Навык станет общим со следующей оценки, название уже не изменить",
    );
    if (nameKey(name) !== nameKey(row.name)) await refuseTaken(work, name);
    if (name === row.name && about === row.about && value === row.value) return null;
    await writePersonal(work.store, id, { name, about, value });
    return `исправлен «${name}»`;
  });
}

export function removeOwnSkill(client: PrismaClient, viewer: Viewer, id: string): Promise<void> {
  return asOwner(client, viewer, async (work) => {
    const { name } = await rowOf(work, id, false);
    await writePersonal(work.store, id, { deletedAt: new Date() });
    return `удалён «${name}»`;
  });
}

export function restoreOwnSkill(client: PrismaClient, viewer: Viewer, id: string): Promise<void> {
  return asOwner(client, viewer, async (work) => {
    const { name } = await rowOf(work, id, true);
    await refuseTaken(work, name);
    await writePersonal(work.store, id, { deletedAt: null });
    return `возвращён «${name}»`;
  });
}
