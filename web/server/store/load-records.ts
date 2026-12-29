// Writes workbook records to the local database and reads them back.
import { randomUUID } from "node:crypto";

import type {
  PeriodCatalog,
  PeriodRecord,
  PersonRecord,
  RatingRecord,
  RatingSide,
  ReviewRecord,
  WorkbookRecords,
} from "../../../src/io/web-records.ts";
import type { Prisma } from "../../generated/client.ts";
import { readCatalog } from "./catalog.ts";
import type { Store } from "./database.ts";

const EMPTY_CONNECTION = "Связь записи с человеком или периодом потеряна";

function reviewKey(periodCode: number, personBookId: string): string {
  return JSON.stringify([periodCode, personBookId]);
}

function catalogValue(catalog: PeriodCatalog): Prisma.InputJsonValue {
  return {
    roles: [...catalog.roles],
    thresholds: [...catalog.thresholds],
    skills: catalog.skills.map(({ weights, ...skill }) => ({ ...skill, weights: [...weights] })),
  };
}

interface PreparedPersons {
  readonly rows: Prisma.PersonCreateManyInput[];
  readonly ids: Map<string, string>;
}

function preparePersons(persons: readonly PersonRecord[]): PreparedPersons {
  const ids = new Map<string, string>();
  const rows = persons.map((person) => {
    const id = randomUUID();
    ids.set(person.bookId, id);
    return {
      id,
      bookId: person.bookId,
      name: person.name,
      role: person.role,
      assignedLevel: person.assignedLevel,
    };
  });
  return { rows, ids };
}

interface PreparedPeriods {
  readonly rows: Prisma.PeriodCreateManyInput[];
  readonly ids: Map<number, string>;
}

function preparePeriods(periods: readonly PeriodRecord[]): PreparedPeriods {
  const ids = new Map<number, string>();
  const rows = periods.map(({ code, catalog }) => {
    const id = randomUUID();
    ids.set(code, id);
    return { id, code, catalog: catalogValue(catalog) };
  });
  return { rows, ids };
}

interface PreparedReviews {
  readonly rows: Prisma.ReviewCreateManyInput[];
  readonly ids: Map<string, string>;
}

function prepareReviews(
  reviews: readonly ReviewRecord[],
  persons: ReadonlyMap<string, string>,
  periods: ReadonlyMap<number, string>,
): PreparedReviews {
  const ids = new Map<string, string>();
  const rows = reviews.map((review) => {
    const id = randomUUID();
    const personId = persons.get(review.personBookId);
    const periodId = periods.get(review.periodCode);
    if (personId === undefined || periodId === undefined) throw new Error(EMPTY_CONNECTION);
    ids.set(reviewKey(review.periodCode, review.personBookId), id);
    return { id, periodId, personId, role: review.role, assignedLevel: review.assignedLevel };
  });
  return { rows, ids };
}

function prepareRatings(
  ratings: readonly RatingRecord[],
  persons: ReadonlyMap<string, string>,
  reviews: ReadonlyMap<string, string>,
): Prisma.RatingCreateManyInput[] {
  const stamp = new Date();
  return ratings.map((rating) => {
    const reviewId = reviews.get(reviewKey(rating.periodCode, rating.personBookId));
    const authorId = persons.get(rating.personBookId);
    if (reviewId === undefined || authorId === undefined) throw new Error(EMPTY_CONNECTION);
    const side: RatingSide = rating.side;
    // A SELF note is authored by the person; a LEAD note is not, or an admin person would
    // learn the tech lead sent a draft when their recall of it changes.
    return {
      reviewId,
      skillId: rating.skillId,
      side,
      value: rating.value,
      cannotRate: rating.cannotRate,
      note: rating.note,
      authorId: side === "LEAD" ? null : authorId,
      updatedAt: stamp,
    };
  });
}

async function clearRecords(store: Store): Promise<void> {
  await store.rating.deleteMany();
  await store.review.deleteMany();
  await store.period.deleteMany();
  await store.person.deleteMany();
}

export async function writeRecords(
  store: Store,
  records: WorkbookRecords,
  isReplace: boolean,
): Promise<void> {
  if (isReplace) await clearRecords(store);
  const persons = preparePersons(records.persons);
  await store.person.createMany({ data: persons.rows });
  const periods = preparePeriods(records.periods);
  await store.period.createMany({ data: periods.rows });
  const reviews = prepareReviews(records.reviews, persons.ids, periods.ids);
  await store.review.createMany({ data: reviews.rows });
  const ratings = prepareRatings(records.ratings, persons.ids, reviews.ids);
  await store.rating.createMany({ data: ratings });
}

async function readPersons(store: Store): Promise<PersonRecord[]> {
  const rows = await store.person.findMany({
    select: { bookId: true, name: true, role: true, assignedLevel: true },
  });
  return rows.flatMap(({ bookId, ...row }) => (bookId === null ? [] : { bookId, ...row }));
}

async function readPeriods(store: Store): Promise<PeriodRecord[]> {
  const rows = await store.period.findMany({ select: { code: true, catalog: true } });
  return rows.map(({ code, catalog }) => ({ code, catalog: readCatalog(catalog) }));
}

async function readReviews(store: Store): Promise<ReviewRecord[]> {
  const rows = await store.review.findMany({
    select: {
      period: { select: { code: true } },
      person: { select: { bookId: true } },
      role: true,
      assignedLevel: true,
    },
  });
  return rows.flatMap(({ period, person, role, assignedLevel }) =>
    person.bookId === null
      ? []
      : { periodCode: period.code, personBookId: person.bookId, role, assignedLevel },
  );
}

async function readRatings(store: Store): Promise<RatingRecord[]> {
  const rows = await store.rating.findMany({
    where: { side: { in: ["SELF", "LEAD"] } },
    select: {
      review: {
        select: { period: { select: { code: true } }, person: { select: { bookId: true } } },
      },
      skillId: true,
      side: true,
      value: true,
      cannotRate: true,
      note: true,
    },
  });
  return rows.flatMap(({ review, side, ...row }) => {
    const { bookId: personBookId } = review.person;
    return personBookId === null || side === "ADMIN"
      ? []
      : { periodCode: review.period.code, personBookId, side, ...row };
  });
}

export async function readRecords(store: Store): Promise<WorkbookRecords> {
  const persons = await readPersons(store);
  const periods = await readPeriods(store);
  const reviews = await readReviews(store);
  const ratings = await readRatings(store);
  return { persons, periods, reviews, ratings };
}
