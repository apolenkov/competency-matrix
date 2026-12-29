import type { ReviewState } from "../../../src/logic/review/access.ts";
import { mainSkills, roleSkills } from "../../../src/logic/review/main-skills.ts";
import type { FilledSkill, ReviewFacts } from "../../../src/logic/review/stage.ts";
import type { Competency } from "../../../src/logic/unified-model.ts";
import { RATING_MODE, type RatingMode } from "../../contract/rating-mode.ts";
import type { Prisma } from "../../generated/client.ts";
import { FOREIGN, Refusal } from "../refusal.ts";
import { type PeriodCatalog, readCatalog, roleIndex, sheetSkills } from "./catalog.ts";
import type { Store } from "./database.ts";
import { latestPeriod, openPeriodRow } from "./periods.ts";
import { filledByReview } from "./ratings.ts";

const REVIEW = {
  person: {
    select: {
      name: true,
      ratingMode: true,
      grade: {
        select: { name: true, expectedLevel: { select: { id: true, name: true } } },
      },
      team: { select: { name: true, lead: { select: { id: true, name: true } } } },
    },
  },
  reviewer: { select: { name: true, deletedAt: true } },
  period: true,
  selfReads: { select: { readerId: true } },
  _count: { select: { results: true, requests: { where: { isAccepted: true, closedAt: null } } } },
} satisfies Prisma.ReviewInclude;

type ReviewRow = Prisma.ReviewGetPayload<{ include: typeof REVIEW }>;

/**
A review with its period and what is filled, without a single rating.
*/
export interface OpenedReview {
  readonly row: ReviewRow;
  readonly catalog: PeriodCatalog;
  /**
  Index of the role in the catalogue of the period.
  */
  readonly role: number;
  readonly skills: readonly Competency[];
  readonly sheet: readonly Competency[];
  readonly sheetIds: ReadonlySet<string>;
  readonly facts: ReviewFacts;
}

/**
The mode frozen with a closed period, the one of the person while the period is open.
*/
export function modeOf({ ratingMode, period, person }: ReviewRow): RatingMode {
  return period.closedAt === null ? person.ratingMode : (ratingMode ?? RATING_MODE.withLead);
}

/**
The reviewer the administrator is told of. The results of a closed period name nobody who has been removed since;
the check itself and the marks stay as they were.
*/
export function shownReviewer({
  period,
  reviewerId,
  reviewer,
}: ReviewRow): { readonly personId: string; readonly name: string } | null {
  if (reviewerId === null || reviewer === null) return null;
  const isGone = period.closedAt !== null && reviewer.deletedAt !== null;
  return isGone ? null : { personId: reviewerId, name: reviewer.name };
}

interface CountedMarks {
  readonly hasLead: boolean;
  /**
  The corrections of the administrator, or their rating in place of the lead.
  */
  readonly hasAdmin: boolean;
}

const NO_SECOND_SIDE: CountedMarks = { hasLead: false, hasAdmin: false };

const COUNTED: Readonly<Record<RatingMode, CountedMarks>> = {
  [RATING_MODE.withLead]: { hasLead: true, hasAdmin: true },
  [RATING_MODE.withAdmin]: { hasLead: false, hasAdmin: true },
  [RATING_MODE.selfOnly]: NO_SECOND_SIDE,
  [RATING_MODE.none]: NO_SECOND_SIDE,
};

/**
The one answer to whose marks count in a review besides the own ones; scores, stages and comparisons all
ask here. Uncounted marks stay in the database and come back with the mode. A lead taken off the check
changes nothing: their sent marks count until the next lead replaces them, and only the self-only mode
leaves them out.
*/
export function countedMarks(row: ReviewRow): CountedMarks {
  return COUNTED[modeOf(row)];
}

export function countedAdmin<Mark>(row: ReviewRow, marks: readonly Mark[]): readonly Mark[] {
  return countedMarks(row).hasAdmin ? marks : [];
}

/**
The administrator stands in place of the lead and is awaited like one.
*/
export function isByAdmin(row: ReviewRow): boolean {
  const { hasLead, hasAdmin } = countedMarks(row);
  return hasAdmin && !hasLead;
}

function counting(row: ReviewRow, filled: readonly FilledSkill[]): readonly FilledSkill[] {
  return countedMarks(row).hasLead ? filled : filled.filter(({ side }) => side !== "LEAD");
}

function opened(row: ReviewRow, filled: readonly FilledSkill[]): OpenedReview {
  const catalog = readCatalog(row.period.catalog);
  const role = roleIndex(catalog, row.role);
  const skills = roleSkills(catalog.skills, role);
  const facts = {
    skillIds: skills.map(({ id }) => id),
    mainSkillIds: mainSkills(catalog.skills, role).map(({ id }) => id),
    filled: counting(row, filled),
    isWithoutLead: row.reviewerId === null && !isByAdmin(row),
    isTalkOpen: row.talkOpenedAt !== null,
    isIssued: row._count.results > 0,
    hasAcceptedRequest: row._count.requests > 0,
  };
  const sheet = sheetSkills(catalog);
  const sheetIds = new Set(sheet.map(({ id }) => id));
  return { row, catalog, role, skills, facts, sheet, sheetIds };
}

export function requireSheetSkills(review: OpenedReview, ids: readonly string[]): void {
  const missing = ids.find((id) => !review.sheetIds.has(id));
  if (missing === undefined) return;
  if (review.catalog.skills.every((skill) => skill.id !== missing)) {
    throw new Refusal("Этого навыка нет в каталоге");
  }
  throw new Refusal("Этот навык не входит в анкету периода");
}

async function open(store: Store, row: ReviewRow): Promise<OpenedReview> {
  const filled = await filledByReview(store, [row.id]);
  return opened(row, filled.get(row.id) ?? []);
}
export function stateOf({ row, facts }: OpenedReview): ReviewState {
  const selfReaderIds = row.selfReads.map(({ readerId }) => readerId);
  return { facts, isClosed: row.period.closedAt !== null, selfReaderIds };
}

/**
The open period leaves out whoever is not rated at all; their marks stay and come back with the mode.
*/
export const IN_ASSESSMENT = {
  period: { closedAt: null },
  person: { deletedAt: null, ratingMode: { not: RATING_MODE.none } },
} satisfies Prisma.ReviewWhereInput;

export async function openReview(store: Store, reviewId: string): Promise<OpenedReview> {
  // A removed person has no review to open any more.
  const where = { id: reviewId, person: { deletedAt: null } };
  const row = await store.review.findUnique({ where, include: REVIEW });
  if (row === null || modeOf(row) === RATING_MODE.none) throw new Refusal(FOREIGN);
  return open(store, row);
}

/**
Two actions on one review go one after another: each checks the stage it will change. The period is held too,
so it cannot be closed in the middle of an action.
*/
export async function lockReview(store: Store, reviewId: string): Promise<OpenedReview> {
  await store.$queryRaw`
    SELECT "Review"."id" FROM "Review" JOIN "Period" ON "Period"."id" = "Review"."periodId"
    WHERE "Review"."id" = ${reviewId} FOR UPDATE OF "Review" FOR SHARE OF "Period"`;
  return openReview(store, reviewId);
}

/**
All reviews of the open period at once and in one order, so two such locks never wait for each other in a circle.
*/
export async function lockCurrentReviews(store: Store): Promise<void> {
  await store.$queryRaw`
    SELECT "Review"."id" FROM "Review" JOIN "Period" ON "Period"."id" = "Review"."periodId"
    WHERE "Period"."closedAt" IS NULL ORDER BY "Review"."id"
    FOR UPDATE OF "Review" FOR SHARE OF "Period"`;
}

export async function currentReviewOf(
  store: Store,
  personId: string,
): Promise<OpenedReview | null> {
  const row = await store.review.findFirst({
    // A removed person has no open review, as for openReview and the lists.
    where: { personId, ...IN_ASSESSMENT },
    orderBy: { period: { code: "desc" } },
    include: REVIEW,
  });
  return row === null ? null : open(store, row);
}

async function reviewsWhere(store: Store, where: Prisma.ReviewWhereInput): Promise<OpenedReview[]> {
  const rows = await store.review.findMany({ where, include: REVIEW });
  const filled = await filledByReview(
    store,
    rows.map((row) => row.id),
  );
  const reviews = rows.map((row) => opened(row, filled.get(row.id) ?? []));
  return reviews.toSorted((a, b) => a.row.person.name.localeCompare(b.row.person.name, "ru"));
}

/**
Reviews of the open period, in the order of the names; a tech lead asks only for their own people.
*/
export function currentReviews(
  store: Store,
  condition: Pick<Prisma.ReviewWhereInput, "reviewerId">,
): Promise<OpenedReview[]> {
  return reviewsWhere(store, { ...condition, ...IN_ASSESSMENT });
}

interface ShownReviews {
  /**
  When the results were summed up; null while the assessment is open and before the first one.
  */
  readonly closedAt: Date | null;
  readonly reviews: readonly OpenedReview[];
}

/**
What the administrator looks at: the open period, or the last closed one while none is open. Nobody else may
ask for it: a tech lead and an employee get nothing of a closed period.
*/
export async function shownReviews(store: Store): Promise<ShownReviews> {
  const last = (await openPeriodRow(store)) === null ? await latestPeriod(store) : null;
  if (last === null) return { closedAt: null, reviews: await currentReviews(store, {}) };
  const reviews = await reviewsWhere(store, { periodId: last.id, person: { deletedAt: null } });
  return {
    closedAt: last.closedAt,
    reviews: reviews.filter(({ row }) => modeOf(row) !== RATING_MODE.none),
  };
}

/**
Whose reviews these are: the review id and the person id.
*/
export async function subjectsOf(
  store: Store,
  rows: readonly { readonly reviewId: string }[],
): Promise<ReadonlyMap<string, string>> {
  const reviews = await store.review.findMany({
    where: { id: { in: [...new Set(rows.map(({ reviewId }) => reviewId))] } },
    select: { id: true, personId: true },
  });
  return new Map(reviews.map(({ id, personId }) => [id, personId]));
}

export interface SkillOfReview {
  readonly reviewId: string;
  readonly skillId: string;
}

/**
The names of the skills as the period of each review holds them; empty for a skill the period does not know.
*/
export async function skillNamesOf(
  store: Store,
  rows: readonly SkillOfReview[],
): Promise<(row: SkillOfReview) => string> {
  const reviews = await store.review.findMany({
    where: { id: { in: [...new Set(rows.map(({ reviewId }) => reviewId))] } },
    select: { id: true, periodId: true },
  });
  const periods = await store.period.findMany({
    where: { id: { in: [...new Set(reviews.map(({ periodId }) => periodId))] } },
    select: { id: true, catalog: true },
  });
  const periodOf = new Map(reviews.map(({ id, periodId }) => [id, periodId]));
  const names = new Map(
    periods.map(({ id, catalog }) => [
      id,
      new Map(readCatalog(catalog).skills.map((skill) => [skill.id, skill.name])),
    ]),
  );
  return ({ reviewId, skillId }) => names.get(periodOf.get(reviewId) ?? "")?.get(skillId) ?? "";
}

export async function markTalkOpened(store: Store, reviewId: string): Promise<void> {
  await store.review.update({ where: { id: reviewId }, data: { talkOpenedAt: new Date() } });
}

export async function writeAgreement(
  store: Store,
  reviewId: string,
  agreement: string,
): Promise<void> {
  await store.review.update({ where: { id: reviewId }, data: { agreement } });
}

/**
The reviews this person checks, in any period.
*/
export async function reviewsCheckedBy(store: Store, reviewerId: string): Promise<OpenedReview[]> {
  const rows = await store.review.findMany({ where: { reviewerId }, include: REVIEW });
  const reviews: OpenedReview[] = [];
  for (const row of rows) reviews.push(await open(store, row));
  return reviews;
}

/**
The last review of each of these people, whoever checks it.
*/
export async function lastReviewIds(
  store: Store,
  personIds: readonly string[],
): Promise<ReadonlySet<string>> {
  const rows = await store.review.findMany({
    where: { personId: { in: [...personIds] } },
    orderBy: { period: { code: "desc" } },
    distinct: ["personId"],
    select: { id: true },
  });
  return new Set(rows.map(({ id }) => id));
}

/**
The latest earlier review of the same person: a source of their own previous ratings.
*/
export async function previousReview(
  store: Store,
  { row }: OpenedReview,
): Promise<{ readonly id: string; readonly periodCode: number } | null> {
  const earlier = await store.review.findFirst({
    where: { personId: row.personId, period: { code: { lt: row.period.code } } },
    orderBy: { period: { code: "desc" } },
    select: { id: true, period: { select: { code: true } } },
  });
  return earlier === null ? null : { id: earlier.id, periodCode: earlier.period.code };
}
