import {
  canReadGrade,
  canReadScore,
  relationTo,
  type Viewer,
} from "../../../src/logic/review/access.ts";
import { isLeadSent, stageOf } from "../../../src/logic/review/stage.ts";
import type { PeopleList } from "../../contract/people.ts";
import type { RatingMode } from "../../contract/rating-mode.ts";
import type { Prisma, PrismaClient } from "../../generated/client.ts";
import { periodPart } from "../admin/admin-sheet.ts";
import { asAdmin } from "../admin/work.ts";
import { refuseIf } from "../refusal.ts";
import { numericOf } from "../review/coverage.ts";
import { NOT_STARTED, pendingAssessment, shownRole, shownState } from "../review/shown-state.ts";
import { dayAndTime } from "../review/wording.ts";
import { adminSentByReview } from "../store/admin-ratings.ts";
import type { Store } from "../store/database.ts";
import { noteSelfReads, writeDecision, writeView } from "../store/journal.ts";
import { LIVE_PRODUCTS } from "../store/products.ts";
import { sentForList } from "../store/ratings.ts";
import {
  countedAdmin,
  countedMarks,
  lockCurrentReviews,
  modeOf,
  type OpenedReview,
  shownReviews,
} from "../store/reviews.ts";
import { liveTeam, lockTeams } from "../store/teams.ts";
import { incompleteCount } from "./checkpoint-count.ts";
import { listedRoles, type ReadyReview, sidesOf, waitingRoles } from "./listed-roles.ts";
const NO_NAME = "Введите имя";
const NO_TEAM = "Такой команды нет";

/**
The contract keeps the row shape inside the list: this is one line of it.
*/
type PeopleListRow = PeopleList["rows"][number];

interface StoredPerson {
  readonly id: string;
  readonly name: string;
  readonly isFemale: boolean;
  readonly isAdmin: boolean;
  readonly lead: PeopleListRow["lead"];
  readonly manualRole: string | null;
  readonly products: PeopleListRow["products"];
  readonly nextRole: string | null;
  readonly ratingMode: RatingMode;
  readonly team: string | null;
  readonly jobTitle: string | null;
  readonly grade: string | null;
}

const STORED = {
  id: true,
  name: true,
  isFemale: true,
  isAdmin: true,
  role: true,
  manualRole: true,
  ratingMode: true,
  products: LIVE_PRODUCTS,
  team: { select: { name: true, lead: { select: { id: true, name: true } } } },
  jobTitle: { select: { name: true } },
  grade: { select: { name: true } },
} satisfies Prisma.PersonSelect;

async function storedPeople(store: Store): Promise<StoredPerson[]> {
  const rows = await store.person.findMany({
    where: { isActive: true, deletedAt: null },
    select: STORED,
  });
  return rows
    .toSorted((a, b) => a.name.localeCompare(b.name, "ru"))
    .map(({ role, products, team, jobTitle, grade, ...person }) => ({
      ...person,
      products: products.map((link) => link.product),
      nextRole: person.manualRole ?? role,
      lead: team?.lead ?? null,
      team: team?.name ?? null,
      jobTitle: jobTitle?.name ?? null,
      grade: grade?.name ?? null,
    }));
}

function leadOf(person: StoredPerson, review: OpenedReview | undefined): PeopleListRow["lead"] {
  // Whoever checked a closed period is not the lead of today.
  const row = review?.row.period.closedAt === null ? review.row : undefined;
  if (row?.reviewerId && row.reviewer) return { id: row.reviewerId, name: row.reviewer.name };
  return person.lead?.id === person.id ? null : person.lead;
}
type Batch = Awaited<ReturnType<typeof sentForList>>;

// Nothing to say of the ratings: a hidden row, the head count, or no open review to wait for.
const NO_RATINGS = { roles: [], sides: null } as const;

function ratedRoles(review: ReadyReview | undefined, sent: Batch, person: StoredPerson) {
  if (review === undefined) return NO_RATINGS;
  const rows = sent.get(review.row.id) ?? [];
  const sides = sidesOf(review, rows);
  const roles = review.isAssessed
    ? listedRoles(review, rows, person.manualRole)
    : waitingRoles(review, person.manualRole);
  return { roles, sides };
}
// The assigned reviewer finds the row open only after an answer to every skill, so nothing is left to them;
// nor is there anything to rate where the self-rating counts alone.
function offerPart(
  viewer: Viewer,
  review: OpenedReview | null,
): Pick<PeopleListRow, "canRate" | "isIssued" | "reviewId" | "isLeadSent" | "pendingReason"> {
  if (review === null) return { canRate: null, isIssued: null, reviewId: null, isLeadSent: null };
  const { row, facts } = review;
  return {
    ...(stageOf(facts) === "filling" && { pendingReason: pendingAssessment(review) }),
    isLeadSent: isLeadSent(facts),
    canRate:
      row.period.closedAt === null &&
      relationTo(viewer, row) !== "reviewer" &&
      countedMarks(row).hasAdmin,
    isIssued: facts.isIssued,
    reviewId: row.id,
  };
}

function isOfClosed(review: OpenedReview | undefined): review is OpenedReview {
  return review !== undefined && review.row.period.closedAt !== null;
}

function listed(
  { viewer, sent }: { readonly viewer: Viewer; readonly sent: Batch | null },
  person: StoredPerson,
  review: ReadyReview | undefined,
): PeopleListRow {
  const shown = review === undefined ? NOT_STARTED : shownState(viewer, review);
  const isHidden = shown.state === "hidden" || person.id === viewer.personId;
  const assessed = review === undefined || isHidden ? null : review.isAssessed;
  const role = shownRole(viewer, person, review ?? null);
  const roles = isHidden || sent === null ? NO_RATINGS : ratedRoles(review, sent, person);
  return {
    personId: person.id,
    name: person.name,
    isFemale: person.isFemale,
    isAdmin: person.isAdmin,
    ...shown,
    jobTitle: person.jobTitle,
    grade: person.grade,
    team: person.team,
    products: person.products,
    lead: leadOf(person, review),
    role,
    ...roles,
    ratingMode: person.id === viewer.personId ? null : person.ratingMode,
    isClosed: isOfClosed(review),
    assessed,
    ...offerPart(viewer, isHidden ? null : (review ?? null)),
  };
}

async function readyReviews(store: Store, viewer: Viewer, opened: readonly OpenedReview[]) {
  const visible = opened.filter(({ row, facts }) => canReadGrade(viewer, row, facts));
  const admin = await adminSentByReview(
    store,
    visible.map(({ row }) => row.id),
  );
  return opened.map((review) => {
    const overrides = countedAdmin(review.row, admin.get(review.row.id) ?? []);
    const adminSent = new Set(overrides.map((value) => value.skillId));
    const numeric = numericOf(review.facts, overrides);
    const facts = { ...review.facts, adminSent };
    const isAssessed = facts.isIssued || canReadScore(viewer, review.row, facts);
    return { ...review, numeric, facts, isAssessed };
  });
}

// A draft or an answer outside every weighted column contributes nothing to the match.
function isSelfUsed({ row, sheet }: OpenedReview, sent: Batch): boolean {
  const values = sent.get(row.id) ?? [];
  const answers = new Set(
    values
      .filter((mark) => mark.side === "SELF" && mark.value !== null)
      .map((mark) => mark.skillId),
  );
  return sheet.some(({ id }) => answers.has(id));
}
async function readScores(
  store: Store,
  viewer: Viewer,
  { people, opened }: { readonly people: StoredPerson[]; readonly opened: ReadyReview[] },
): Promise<Batch> {
  const active = new Set(people.map((person) => person.id));
  const ids = opened
    .filter(
      (review) =>
        active.has(review.row.personId) &&
        canReadGrade(viewer, review.row, review.facts) &&
        review.isAssessed,
    )
    .map(({ row }) => row.id);
  const sent = await sentForList(store, ids);
  if (ids.length > 0) {
    const reads = opened
      .filter((review) => isSelfUsed(review, sent))
      .map((review) => review.row.id);
    if (reads.length > 0) await noteSelfReads(store, viewer.personId, reads);
    await writeView(store, viewer.personId);
  }
  return sent;
}

/**
A closed period speaks for itself: the role named by hand and the mode chosen since then belong to the next one.
*/
function heldBy(person: StoredPerson, review: OpenedReview | undefined): StoredPerson {
  return isOfClosed(review)
    ? { ...person, manualRole: null, ratingMode: modeOf(review.row) }
    : person;
}

/**
The summary reports gaps only within the same set of reviews the viewer can see.
A checkpoint is described by its time and count, never by any stored answers.
*/
async function dashboardPeriod(
  store: Store,
  viewer: Viewer,
  opened: readonly ReadyReview[],
): Promise<PeopleList["period"]> {
  const period = await periodPart(store);
  if (period === null) return null;
  const { _max, _count } = await store.periodCheckpoint.aggregate({
    where: { periodId: period.id },
    _max: { at: true },
    _count: { _all: true },
  });
  const incomplete = incompleteCount(
    opened.map(({ row, facts, numeric }) => ({
      included: row.personId !== viewer.personId && canReadGrade(viewer, row, facts),
      required: facts.mainSkillIds,
      numeric,
    })),
  );
  const at = _max.at === null ? null : dayAndTime(_max.at);
  return { ...period, checkpoint: { at, count: _count._all, incomplete } };
}

async function listOf(
  store: Store,
  viewer: Viewer,
  mode: "roles" | "summary",
): Promise<PeopleList> {
  await lockCurrentReviews(store);
  const { closedAt, reviews: shown } = await shownReviews(store);
  const isPast = closedAt !== null;
  // The summary leads to the people still to rate, and a closed period has none.
  const opened = await readyReviews(store, viewer, isPast && mode === "summary" ? [] : shown);
  const reviews = new Map(opened.map((review) => [review.row.personId, review]));
  const people = await storedPeople(store);
  const sent = mode === "roles" ? await readScores(store, viewer, { people, opened }) : null;
  return {
    period:
      mode === "summary" ? await dashboardPeriod(store, viewer, opened) : await periodPart(store),
    hasPastResults: isPast && shown.length > 0,
    rows: people.map((person) => {
      const review = reviews.get(person.id);
      return listed({ viewer, sent }, heldBy(person, review), review);
    }),
  };
}

/**
The list of the «People» screen, by name.
*/
export function peopleList(
  client: PrismaClient,
  viewer: Viewer,
  mode: "roles" | "summary" = "roles",
): Promise<PeopleList> {
  return asAdmin(client, viewer, (store) => listOf(store, viewer, mode));
}

interface NewPerson {
  readonly name: string;
  /**
  The team that takes the person in at once; absent for a person without a team.
  */
  readonly teamId?: string | undefined;
}

/**
A person of one name: no role and no marks until somebody adds them, and a team only when it is named.
The answer carries the id so the screen can show the new person at once.
*/
export function createPerson(
  client: PrismaClient,
  viewer: Viewer,
  { name, teamId }: NewPerson,
): Promise<{ readonly personId: string }> {
  const actorId = viewer.personId;
  return asAdmin(client, viewer, async (store) => {
    const trimmed = name.trim();
    refuseIf(trimmed === "", NO_NAME);
    await lockTeams(store);
    const team = teamId === undefined ? null : await liveTeam(store, teamId);
    refuseIf(teamId !== undefined && team === null, NO_TEAM);
    const data = { name: trimmed, teamId: team?.id ?? null };
    const { id: personId } = await store.person.create({ data, select: { id: true } });
    const subject = team === null ? "новый человек" : `новый человек, команда «${team.name}»`;
    await writeDecision(store, { actorId, action: "CHANGE_PERSON", targetId: personId, subject });
    return { personId };
  });
}
