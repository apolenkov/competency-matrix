/**
The skills people add for themselves. They stand apart from the ratings, so no score reads them.
*/
import type { PersonalDraft } from "../../contract/personal.ts";
import type { Prisma } from "../../generated/client.ts";
import type { Store } from "./database.ts";
import { WORKING } from "./people.ts";

/**
The same name whatever its letters and spaces.
*/
export function nameKey(name: string): string {
  return name.normalize("NFC").trim().replaceAll(/\s+/gu, " ").toLocaleLowerCase("ru");
}

export type StoredPersonal = Prisma.PersonalSkillGetPayload<object>;

const ORDER = [
  { createdAt: "asc" },
  { id: "asc" },
] satisfies Prisma.PersonalSkillOrderByWithRelationInput[];

export async function personalOf(store: Store, personId: string): Promise<StoredPersonal[]> {
  return store.personalSkill.findMany({ where: { personId, deletedAt: null }, orderBy: ORDER });
}

export type FoundPersonal = Prisma.PersonalSkillGetPayload<{
  include: { sharedSkill: { select: { deletedAt: true } } };
}>;

/**
One skill of this very person, removed or not; somebody else's is as absent as an unknown one.
*/
export async function findPersonal(
  store: Store,
  personId: string,
  id: string,
): Promise<FoundPersonal | null> {
  const include = { sharedSkill: { select: { deletedAt: true } } };
  return store.personalSkill.findFirst({ where: { id, personId }, include });
}

export async function addPersonal(
  store: Store,
  personId: string,
  draft: PersonalDraft,
): Promise<void> {
  await store.personalSkill.create({ data: { ...draft, personId } });
}

export async function writePersonal(
  store: Store,
  id: string,
  data: PersonalDraft | { readonly deletedAt: Date | null },
): Promise<void> {
  await store.personalSkill.update({ where: { id }, data });
}

export type NamedPersonal = Prisma.PersonalSkillGetPayload<{
  include: { person: { select: { name: true } } };
}>;

/**
The live skills of all working people but the named ones.
*/
export async function personalExcept(
  store: Store,
  personIds: readonly string[],
): Promise<NamedPersonal[]> {
  return store.personalSkill.findMany({
    where: { deletedAt: null, personId: { notIn: [...personIds] }, person: WORKING },
    orderBy: ORDER,
    include: { person: { select: { name: true } } },
  });
}

/**
The person cannot change or remove the skill until the decision about it is written.
*/
export async function lockPersonal(store: Store, id: string): Promise<void> {
  await store.$queryRaw`SELECT "id" FROM "PersonalSkill" WHERE "id" = ${id} FOR UPDATE`;
}

/**
Without a skill of the catalogue the personal one stays personal.
*/
export async function decidePersonal(
  store: Store,
  id: string,
  { decidedById, sharedSkillId }: { readonly decidedById: string; readonly sharedSkillId?: string },
): Promise<void> {
  const decision = sharedSkillId === undefined ? "KEPT" : "SHARED";
  await store.personalSkill.update({
    where: { id },
    data: { decision, decidedAt: new Date(), decidedById, sharedSkillId: sharedSkillId ?? null },
  });
}
