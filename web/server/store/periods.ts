import { RATING_MODE } from "../../contract/rating-mode.ts";
import type { Prisma } from "../../generated/client.ts";
import { type PeriodCatalog, readCatalog, sheetSkills } from "./catalog.ts";
import type { Store } from "./database.ts";
import type { Assignment } from "./people.ts";

/**
Nobody else opens a period until this transaction ends.
*/
export async function lockPeriods(store: Store): Promise<void> {
  await store.$executeRaw`LOCK TABLE "Period" IN SHARE ROW EXCLUSIVE MODE`;
}

interface PeriodRow {
  readonly id: string;
  readonly code: number;
  readonly closedAt: Date | null;
}

const PERIOD = { id: true, code: true, closedAt: true } satisfies Prisma.PeriodSelect;

export async function openPeriodRow(store: Store): Promise<PeriodRow | null> {
  return store.period.findFirst({
    where: { closedAt: null },
    orderBy: { code: "desc" },
    select: PERIOD,
  });
}

export async function latestPeriod(store: Store): Promise<PeriodRow | null> {
  return store.period.findFirst({ orderBy: { code: "desc" }, select: PERIOD });
}

/**
The questionnaire of the latest period, closed or not: it is one for everybody.
*/
export async function latestSheet(store: Store): Promise<PeriodCatalog["skills"]> {
  const period = await store.period.findFirst({
    orderBy: { code: "desc" },
    select: { catalog: true },
  });
  return period === null ? [] : sheetSkills(readCatalog(period.catalog));
}

/**
Each review keeps the mode its person has now: a later change leaves the closed period as it was.
*/
async function freezeModes(store: Store, periodId: string): Promise<void> {
  await store.$executeRaw`
    UPDATE "Review" SET "ratingMode" = "Person"."ratingMode" FROM "Person"
    WHERE "Person"."id" = "Review"."personId" AND "Review"."periodId" = ${periodId}`;
}

/**
Waits for the actions that are under way, then no new one starts. Zero: there is no such open period.
The locks go in the order of every other action, periods, reviews, period, so none waits in a circle.
*/
export async function closeRow(store: Store, periodId: string): Promise<number> {
  await lockPeriods(store);
  await store.$queryRaw`
    SELECT "id" FROM "Review" WHERE "periodId" = ${periodId} ORDER BY "id" FOR UPDATE`;
  const { count } = await store.period.updateMany({
    where: { id: periodId, closedAt: null },
    data: { closedAt: new Date() },
  });
  if (count > 0) await freezeModes(store, periodId);
  return count;
}

/**
Who checked whom in the period.
*/
async function reviewersIn(
  store: Store,
  periodId: string,
): Promise<ReadonlyMap<string, Assignment>> {
  const rows = await store.review.findMany({
    where: { periodId },
    select: { personId: true, reviewerId: true, isNamed: true },
  });
  return new Map(rows.map(({ personId, ...assignment }) => [personId, assignment]));
}

/**
The tech lead of the team; without a team the tech lead of the previous period. Nobody checks themselves.
*/
function defaultReviewer(
  person: {
    readonly id: string;
    readonly team: { readonly leadId: string | null; readonly deletedAt: Date | null } | null;
  },
  previous: ReadonlyMap<string, Assignment>,
  working: ReadonlySet<string>,
): Assignment {
  const { team } = person;
  const lead = team?.deletedAt === null ? team.leadId : null;
  const candidates = [{ reviewerId: lead, isNamed: false }, previous.get(person.id)];
  return (
    candidates.find((candidate) => {
      const id = candidate?.reviewerId;
      return id != null && id !== person.id && working.has(id);
    }) ?? NOBODY
  );
}

const NOBODY: Assignment = { reviewerId: null, isNamed: false };

/**
A review created from a card names nobody where it would be the one who saves: no check is taken by oneself.
*/
function notOwn(assignment: Assignment, actorId: string | null): Assignment {
  return assignment.reviewerId === actorId ? NOBODY : assignment;
}

const REVIEWED = {
  id: true,
  role: true,
  manualRole: true,
  assignedLevel: true,
  ratingMode: true,
  team: { select: { leadId: true, deletedAt: true } },
} satisfies Prisma.PersonSelect;

/**
A review for every working person who has a role.
*/
async function reviewsOf(
  store: Store,
  { periodId, previousId }: { readonly periodId: string; readonly previousId: string | undefined },
  actorId: string | null = null,
): Promise<Prisma.ReviewCreateManyInput[]> {
  const reviewers =
    previousId === undefined ? new Map<string, Assignment>() : await reviewersIn(store, previousId);
  const people = await store.person.findMany({
    where: { isActive: true, deletedAt: null },
    select: REVIEWED,
  });
  const working = new Set(people.map(({ id }) => id));
  return people.flatMap((person) => {
    const { id: personId, assignedLevel } = person;
    const role = person.manualRole ?? person.role;
    const assignment =
      person.ratingMode === RATING_MODE.withLead
        ? defaultReviewer(person, reviewers, working)
        : NOBODY;
    return role === null || person.ratingMode === RATING_MODE.none
      ? []
      : { periodId, personId, role, assignedLevel, ...notOwn(assignment, actorId) };
  });
}

/**
Opens the period with a review for every working person who has a role.
*/
export async function addPeriod(
  store: Store,
  period: { readonly code: number; readonly catalog: PeriodCatalog },
  previousId: string | undefined,
): Promise<void> {
  const { id } = await store.period.create({ data: period, select: { id: true } });
  await store.review.createMany({ data: await reviewsOf(store, { periodId: id, previousId }) });
}

/**
Whoever had no role when the period was opened has no review in it: with a role they get one at once, the same
as at the opening, but never with the one who saves as the reviewer. A role the period does not know, or one
without weights, waits for the next period. Call it under lockPeriods. Tells whether the review has been added.
*/
export async function didJoinOpenPeriod(
  store: Store,
  { personId, actorId }: { readonly personId: string; readonly actorId: string },
): Promise<boolean> {
  const open = await store.review.count({ where: { personId, period: { closedAt: null } } });
  const period = await store.period.findFirst({
    where: { closedAt: null },
    orderBy: { code: "desc" },
  });
  if (period === null || open > 0) return false;
  const previous = await store.period.findFirst({
    where: { code: { lt: period.code } },
    orderBy: { code: "desc" },
    select: { id: true },
  });
  const reviews = await reviewsOf(
    store,
    { periodId: period.id, previousId: previous?.id },
    actorId,
  );
  const { roles, skills } = readCatalog(period.catalog);
  const own = reviews.filter((review) => {
    const place = roles.indexOf(review.role);
    const isScored = skills.some(({ weights }) => (weights[place] ?? 0) > 0);
    return review.personId === personId && isScored;
  });
  await store.review.createMany({ data: own });
  return own.length > 0;
}
