/**
The five reference books with rows of their own, each behind one shape.
*/
import type { Store } from "./database.ts";
import { product } from "./products.ts";
export type BookKind = "product" | "job" | "grade" | "level" | "stage";

export interface Entry {
  readonly id: string;
  readonly name: string;
  readonly gradeId?: string | null;
  readonly expectedLevelId?: string | null;
  readonly fromPoints?: number;
  readonly about?: string;
  readonly position?: number;
}

export interface Fields {
  readonly name: string;
  readonly gradeId: string | null;
  readonly expectedLevelId: string | null;
  readonly fromPoints: number;
  readonly about: string;
}

/**
Who holds a value: people, and the job titles, grades or skills that point to it.
*/
export interface Held {
  readonly people: readonly string[];
  readonly others: readonly string[];
}

export interface Book {
  readonly title: string;
  readonly rows: (store: Store) => Promise<Entry[]>;
  readonly add: (store: Store, fields: Fields, position: number) => Promise<void>;
  readonly write: (store: Store, id: string, fields: Partial<Fields>) => Promise<void>;
  readonly place: (store: Store, id: string, position: number) => Promise<void>;
  readonly setDeleted: (store: Store, id: string, deletedAt: Date | null) => Promise<void>;
  /**
  Everyone who points to the value, or only those nobody has deleted.
  */
  readonly holders: (store: Store, entry: Entry, only?: typeof LIVING) => Promise<Held>;
  readonly assign: (store: Store, held: Held, entry: Entry) => Promise<void>;
}

export const LIVING = { deletedAt: null } as const;
const LIVE = { where: LIVING, orderBy: { position: "asc" } } as const;
const ID = { id: true } as const;

function ids(rows: readonly { readonly id: string }[]): string[] {
  return rows.map(({ id }) => id);
}

function among(held: readonly string[]): { readonly id: { readonly in: string[] } } {
  return { id: { in: [...held] } };
}

const job: Book = {
  title: "Должности",
  rows: (store) => store.jobTitle.findMany(LIVE),
  add: async (store, { name, gradeId }, position) => {
    await store.jobTitle.create({ data: { name, gradeId, position } });
  },
  write: async (store, id, { name, gradeId }) => {
    const data = { ...(name !== undefined && { name }), ...(gradeId !== undefined && { gradeId }) };
    await store.jobTitle.update({ where: { id }, data });
  },
  place: async (store, id, position) => {
    await store.jobTitle.update({ where: { id }, data: { position } });
  },
  setDeleted: async (store, id, deletedAt) => {
    await store.jobTitle.update({ where: { id }, data: { deletedAt } });
  },
  holders: async (store, { id }, only) => {
    const people = await store.person.findMany({ where: { jobTitleId: id, ...only }, select: ID });
    return { people: ids(people), others: [] };
  },
  assign: async (store, { people }, { id }) => {
    await store.person.updateMany({ where: among(people), data: { jobTitleId: id } });
  },
};

const grade: Book = {
  title: "Грейды HR",
  rows: (store) => store.grade.findMany(LIVE),
  add: async (store, { name, expectedLevelId }, position) => {
    await store.grade.create({ data: { name, expectedLevelId, position } });
  },
  write: async (store, id, { name, expectedLevelId }) => {
    const level = expectedLevelId !== undefined && { expectedLevelId };
    await store.grade.update({
      where: { id },
      data: { ...(name !== undefined && { name }), ...level },
    });
  },
  place: async (store, id, position) => {
    await store.grade.update({ where: { id }, data: { position } });
  },
  setDeleted: async (store, id, deletedAt) => {
    await store.grade.update({ where: { id }, data: { deletedAt } });
  },
  holders: async (store, { id }, only) => {
    const people = await store.person.findMany({ where: { gradeId: id, ...only }, select: ID });
    const titles = await store.jobTitle.findMany({ where: { gradeId: id, ...only }, select: ID });
    return { people: ids(people), others: ids(titles) };
  },
  assign: async (store, { people, others }, { id }) => {
    await store.person.updateMany({ where: among(people), data: { gradeId: id } });
    await store.jobTitle.updateMany({ where: among(others), data: { gradeId: id } });
  },
};

const level: Book = {
  title: "Уровни по навыкам",
  rows: (store) => store.level.findMany({ where: LIVING, orderBy: { fromPoints: "asc" } }),
  add: async (store, { name, fromPoints }) => {
    await store.level.create({ data: { name, fromPoints } });
  },
  write: async (store, id, { name, fromPoints }) => {
    const from = fromPoints !== undefined && { fromPoints };
    await store.level.update({
      where: { id },
      data: { ...(name !== undefined && { name }), ...from },
    });
  },
  // The order of the levels is the order of their thresholds.
  place: () => Promise.resolve(),
  setDeleted: async (store, id, deletedAt) => {
    await store.level.update({ where: { id }, data: { deletedAt } });
  },
  holders: async (store, { id, name }, only) => {
    const people = await store.person.findMany({
      where: { assignedLevel: name, ...only },
      select: ID,
    });
    const grades = await store.grade.findMany({
      where: { expectedLevelId: id, ...only },
      select: ID,
    });
    return { people: ids(people), others: ids(grades) };
  },
  assign: async (store, { people, others }, { id, name }) => {
    await store.person.updateMany({ where: among(people), data: { assignedLevel: name } });
    await store.grade.updateMany({ where: among(others), data: { expectedLevelId: id } });
  },
};

const stage: Book = {
  title: "Темы навыков",
  rows: (store) => store.stage.findMany(LIVE),
  add: async (store, { name, about }, position) => {
    await store.stage.create({ data: { name, about, position } });
  },
  write: async (store, id, { name, about }) => {
    const data = { ...(name !== undefined && { name }), ...(about !== undefined && { about }) };
    await store.stage.update({ where: { id }, data });
  },
  place: async (store, id, position) => {
    await store.stage.update({ where: { id }, data: { position } });
  },
  setDeleted: async (store, id, deletedAt) => {
    await store.stage.update({ where: { id }, data: { deletedAt } });
  },
  holders: async (store, { id }, only) => {
    const skills = await store.skill.findMany({ where: { stageId: id, ...only }, select: ID });
    return { people: [], others: ids(skills) };
  },
  assign: async (store, { others }, { id }) => {
    await store.skill.updateMany({ where: among(others), data: { stageId: id } });
  },
};

/**
How many uses the viewer is told about: the words around the number count people, so job titles
and grades that point to a value never join the count; a stage, which only skills hold, is counted
by them. They are not counted on a level: the number, or a refusal that depends on it, would tell
an administrator their own assigned one.
*/
export function seenUses(kind: BookKind, { people, others }: Held, viewerId: string): number {
  if (kind === "stage") return others.length;
  return kind === "level" ? people.filter((id) => id !== viewerId).length : people.length;
}

/**
Everyone who still stands on the value, also the job titles and the grades: a deletion must move
all of them to a replacement, not only the people. A stage counts its skills, and the viewer's own
level stays out of it, as it stays out of the told number.
*/
export function heldUses(kind: BookKind, { people, others }: Held, viewerId: string): number {
  if (kind === "stage") return others.length;
  const counted = kind === "level" ? people.filter((id) => id !== viewerId) : people;
  return counted.length + others.length;
}

export const BOOKS: Readonly<Record<BookKind, Book>> = { product, job, grade, level, stage };

export async function scaleSteps(
  store: Store,
): Promise<{ readonly value: number; readonly name: string }[]> {
  return store.scaleStep.findMany({ orderBy: { value: "asc" } });
}

export async function writeScaleStep(store: Store, value: number, name: string): Promise<void> {
  await store.scaleStep.update({ where: { value }, data: { name } });
}
