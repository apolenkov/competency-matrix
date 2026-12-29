import type { Store } from "./database.ts";

/**
Who may sign in: a removed person has neither a session nor a password any more.
*/
export const WORKING = { isActive: true, deletedAt: null } as const;

export interface PersonName {
  readonly id: string;
  readonly name: string;
  readonly isAdmin: boolean;
}

/**
Working people in the order of their names.
*/
export async function activePeople(store: Store): Promise<PersonName[]> {
  const rows = await store.person.findMany({
    where: { isActive: true, deletedAt: null },
    select: { id: true, name: true, isAdmin: true },
  });
  return rows.toSorted((a, b) => a.name.localeCompare(b.name, "ru"));
}

/**
Two requests of one person go one after another.
*/
export async function lockPerson(store: Store, personId: string): Promise<void> {
  await store.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${personId} FOR NO KEY UPDATE`;
}

export async function isActivePerson(store: Store, personId: string): Promise<boolean> {
  return (
    (await store.person.count({ where: { id: personId, isActive: true, deletedAt: null } })) > 0
  );
}

export async function namesOf(
  store: Store,
  personIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const rows = await store.person.findMany({
    where: { id: { in: [...new Set(personIds)] } },
    select: { id: true, name: true },
  });
  return new Map(rows.map(({ id, name }) => [id, name]));
}

/**
Holds the working administrators until the transaction ends and tells who they are by then.
*/
export async function lockAdmins(store: Store): Promise<readonly string[]> {
  const rows = await store.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Person" WHERE "isAdmin" AND "isActive" AND "deletedAt" IS NULL
    ORDER BY "id" FOR NO KEY UPDATE`;
  return rows.map(({ id }) => id);
}

export async function writeAdmin(store: Store, personId: string, isAdmin: boolean): Promise<void> {
  await store.person.update({ where: { id: personId }, data: { isAdmin } });
}

export async function isAdminPerson(store: Store, personId: string): Promise<boolean> {
  return (await store.person.count({ where: { id: personId, isAdmin: true } })) > 0;
}

export interface Assignment {
  readonly reviewerId: string | null;
  readonly isNamed: boolean;
}

/**
A new tech lead for the review; the ratings are the business of ratings.ts.
*/
export async function writeReviewer(
  store: Store,
  reviewId: string,
  data: Assignment,
): Promise<void> {
  await store.review.update({ where: { id: reviewId }, data });
}
