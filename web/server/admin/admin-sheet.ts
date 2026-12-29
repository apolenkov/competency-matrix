import { canReadGrade, type Viewer } from "../../../src/logic/review/access.ts";
import { weakTopics } from "../../../src/logic/review/topics.ts";
import type { AdminRow, AdminSheet, ReviewerChoice } from "../../contract/admin.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { periodLevel, verdictOf } from "../person/score.ts";
import { hasMainMarks } from "../review/coverage.ts";
import { otherLeadOf } from "../review/other-lead.ts";
import { thresholdsOf } from "../review/pairs.ts";
import { type Scores, type SeenPerson, seenPerson } from "../review/person-row.ts";
import { dayOf, periodTitle } from "../review/wording.ts";
import type { Store } from "../store/database.ts";
import { noteSelfReads, writeView } from "../store/journal.ts";
import { activePeople } from "../store/people.ts";
import { openPeriodRow } from "../store/periods.ts";
import {
  lockCurrentReviews,
  type OpenedReview,
  shownReviewer,
  shownReviews,
} from "../store/reviews.ts";
import { readTeams } from "../store/teams.ts";
import { analysisRoles } from "./ratings-view.ts";
import { asAdmin } from "./work.ts";

interface Listed {
  /**
  False for the viewer's own row, and while the viewer may not learn anything of this person.
  */
  readonly isGraded: boolean;
  readonly row: AdminRow;
  readonly pairs: SeenPerson["pairs"];
}

/**
The skills of the role where the two marks differ; null while the pairs are closed to the viewer.
*/
function differencesOf(pairs: SeenPerson["pairs"]): number | null {
  const differing = pairs?.filter(
    ({ self, lead }) => self !== null && lead !== null && self !== lead,
  );
  return differing?.length ?? null;
}

interface SheetLook {
  readonly viewer: Viewer;
  readonly scores: Scores | "analysis";
}

async function seenRow(store: Store, look: SheetLook, review: OpenedReview) {
  const { viewer } = look;
  const scores = look.scores === "analysis" ? "read" : look.scores;
  const seen = await seenPerson(store, { viewer, scores }, review);
  if (seen.pairs === null || look.scores !== "analysis") return seen;
  const roles = await analysisRoles(store, viewer, review);
  return { ...seen, row: { ...seen.row, ...roles } };
}

function expectedOf(viewer: Viewer, { personId, person }: OpenedReview["row"]) {
  // Nobody learns the level of their own grade.
  return personId === viewer.personId ? null : (person.grade?.expectedLevel ?? null);
}

function gradeOf(viewer: Viewer, review: OpenedReview, row: SeenPerson["row"]) {
  const grade = review.row.person.grade?.name ?? null;
  const expected = expectedOf(viewer, review.row);
  const gradeLevel = periodLevel(review.catalog, expected);
  const verdict = verdictOf(review.catalog, row, gradeLevel);
  const isLevelMissing = expected !== null && gradeLevel === null && row.points !== null;
  return { grade, gradeLevel, verdict, isLevelMissing };
}

async function listed(store: Store, look: SheetLook, review: OpenedReview): Promise<Listed> {
  const { viewer } = look;
  const { row, pairs } = await seenRow(store, look, review);
  const { personId } = review.row;
  const isGraded = canReadGrade(viewer, review.row, review.facts);
  const otherLead = otherLeadOf(review);
  const differences = differencesOf(pairs);
  const isWithoutLead = review.facts.isWithoutLead === true;
  // A sent rating of a former lead or of an administrator counts too: the score is not the self-rating's.
  // Never for the own row: who the mode leaves to rate is what it would tell.
  const isSelfOnly =
    personId !== viewer.personId &&
    isWithoutLead &&
    pairs?.some(({ lead }) => lead !== null) !== true;
  const checked = { reviewer: shownReviewer(review.row), isSelfOnly, otherLead };
  const own = { personId, ...gradeOf(viewer, review, row), ...checked, differences };
  const coverage = { hasMainMarks: hasMainMarks(review.facts.mainSkillIds, pairs, isSelfOnly) };
  // The self-rating is the whole of the rating then: nobody is left to make it final.
  const isPreliminary = row.isPreliminary && !isWithoutLead;
  return { isGraded, pairs, row: { ...row, ...own, ...coverage, isPreliminary } };
}

async function reviewerChoices(
  store: Store,
  reviews: readonly OpenedReview[],
): Promise<ReviewerChoice[]> {
  const people = await activePeople(store);
  return people.map(({ id, name, isAdmin }) => ({
    personId: id,
    name,
    isAdmin,
    load: reviews.filter(({ row }) => row.reviewerId === id).length,
  }));
}

export async function periodPart(store: Store): Promise<AdminSheet["period"]> {
  const period = await openPeriodRow(store);
  return period === null ? null : { id: period.id, title: periodTitle(period.code) };
}

/**
A score or the means of the topics show the self-rating, so the look is kept.
*/
async function noteLooks(
  store: Store,
  people: readonly Listed[],
  { personId }: Viewer,
): Promise<void> {
  const others = people.filter(({ isGraded }) => isGraded);
  const shown = others.filter(({ pairs }) => pairs !== null).map(({ row }) => row.reviewId);
  await noteSelfReads(store, personId, shown);
  const isScored = others.some(({ row }) => row.points !== null);
  if (isScored) await writeView(store, personId);
}

function topicsOf(people: readonly Listed[]): AdminSheet["topics"] {
  const open = people.flatMap(({ row, pairs }) =>
    pairs === null ? [] : { name: row.name, pairs },
  );
  return {
    people: open.map(({ name }) => name),
    rows: weakTopics(open.map(({ pairs }) => pairs)),
  };
}

/**
Everyone in the open period, or in the last closed one while none is open. A look at somebody's score goes
into the journal before the page is shown.
*/
export function adminSheet(
  client: PrismaClient,
  viewer: Viewer,
  scores: Scores | "analysis",
): Promise<AdminSheet> {
  return asAdmin(client, viewer, async (store) => {
    await lockCurrentReviews(store);
    const { closedAt, reviews } = await shownReviews(store);
    const people: Listed[] = [];
    for (const review of reviews) {
      people.push(await listed(store, { viewer, scores }, review));
    }
    await noteLooks(store, people, viewer);
    const [first] = reviews;
    return {
      period: await periodPart(store),
      closedOn: closedAt === null ? null : dayOf(closedAt),
      thresholds: first === undefined ? [] : thresholdsOf(first.catalog),
      people: people.map(({ row }) => row),
      reviewers: await reviewerChoices(store, reviews),
      teams: await readTeams(store),
      topics: topicsOf(people),
    };
  });
}
