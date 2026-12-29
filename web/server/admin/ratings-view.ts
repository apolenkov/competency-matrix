import {
  canReadGrade,
  canReadScore,
  isHeldBack,
  type Viewer,
} from "../../../src/logic/review/access.ts";
import { matchRoles, type RoleMatch } from "../../../src/logic/review/role-match.ts";
import { roleReasons, type TopicReason } from "../../../src/logic/review/role-reasons.ts";
import { sharesOf } from "../../../src/logic/review/score.ts";
import { seniorProducts } from "../../../src/logic/senior-products.ts";
import type { AdminRow, ComparedRole, MarkChange, RatingsView } from "../../contract/admin.ts";
import type { RoleScore } from "../../contract/role-scores.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { effectiveMarks, levelAt, roleScoresOf } from "../person/score.ts";
import { FOREIGN, refuseIf } from "../refusal.ts";
import { isRoleCovered, numericOf } from "../review/coverage.ts";
import { readAllPairs, readCatalogPairs, withAdminMarks, withoutWeight } from "../review/pairs.ts";
import { headOf } from "../review/review-head.ts";
import { withAdminAnswers } from "../review/shown-state.ts";
import { dayAndTime } from "../review/wording.ts";
import { HELD_BACK } from "../review/work.ts";
import { adminSentByReview, readAdminRatings } from "../store/admin-ratings.ts";
import { isProduct } from "../store/catalog.ts";
import type { Store } from "../store/database.ts";
import { writeView } from "../store/journal.ts";
import { changesOf } from "../store/ratings.ts";
import { countedAdmin, lockReview, type OpenedReview } from "../store/reviews.ts";
import { asAdmin } from "./work.ts";

async function markChanges(store: Store, { row }: OpenedReview): Promise<MarkChange[]> {
  const rows = await changesOf(store, row.id);
  const isClosed = row.period.closedAt !== null;
  return rows.map(({ skillId, actor, fromValue, toValue, reason, at }) => ({
    skillId,
    // Whoever has been removed since is not named by a closed period, as in shownReviewer.
    who: isClosed && actor.deletedAt !== null ? "" : actor.name,
    from: fromValue,
    to: toValue,
    reason,
    at: dayAndTime(at),
  }));
}

/**
The one percent of a role, with some answers missing as well; the minimum waits until everything is rated.
*/
function percentOf(
  match: RoleMatch | undefined,
  reasons: readonly TopicReason[],
  isCovered: boolean,
): Pick<ComparedRole, "percentage" | "meetsMinimum"> {
  const hasAnswers = reasons.some(({ skills }) => skills.some(({ mark }) => mark !== null));
  if (match === undefined || !hasAnswers) return { percentage: null, meetsMinimum: null };
  const isAllRated = isCovered && match.unanswered === 0;
  return {
    percentage: match.percentage,
    meetsMinimum: isAllRated ? match.meetsMinimum : null,
  };
}

/**
The level a role has reached by the answers there are: a missing answer counts for nothing, so the
level can only grow when the rest is rated.
*/
function levelSoFar(
  catalog: OpenedReview["catalog"],
  { level }: RoleScore,
  percentage: number | null,
): Partial<Pick<RoleScore, "level" | "levelReason">> {
  return level !== null || percentage === null || percentage === 0
    ? {}
    : { level: levelAt(catalog, percentage), levelReason: null };
}

/**
Every role names its level; where some answers are missing, the minimum stays null and the screen
says so beside the level.
*/
async function coveredScores(
  store: Store,
  { row, facts, catalog }: OpenedReview,
  marks: ReturnType<typeof effectiveMarks>,
): Promise<ComparedRole[]> {
  const scores = roleScoresOf(catalog, marks);
  const { byRole } = matchRoles({ ...catalog, minimums: catalog.roleMinimums, marks });
  const overrides = await adminSentByReview(store, [row.id]);
  const numeric = numericOf(facts, countedAdmin(row, overrides.get(row.id) ?? []));
  return scores.map((score, role) => {
    const isCovered = isRoleCovered(numeric, catalog.skills, role);
    const reasons = roleReasons({ ...catalog, role }, marks);
    const percent = percentOf(byRole[role], reasons, isCovered);
    return {
      ...score,
      ...levelSoFar(catalog, score, percent.percentage),
      ...percent,
      reasons,
    };
  });
}

export async function analysisRoles(
  store: Store,
  viewer: Viewer,
  review: OpenedReview,
): Promise<Pick<AdminRow, "matches" | "seniorProducts">> {
  const pairs = await readCatalogPairs(store, viewer, review);
  const marks = effectiveMarks(pairs);
  const scores = await coveredScores(store, review, marks);
  const matches = scores
    .filter((score) => score.roleName === review.row.role || score.meetsMinimum === true)
    .map(({ roleName, level, percentage, levelReason, meetsMinimum }) => ({
      roleName,
      level,
      percentage,
      levelReason,
      meetsMinimum,
    }))
    .toSorted((a, b) => (b.percentage ?? -1) - (a.percentage ?? -1));
  const products = new Set(review.catalog.skills.filter((s) => isProduct(s)).map(({ id }) => id));
  return { matches, seniorProducts: seniorProducts(pairs, products) };
}

async function viewOf(store: Store, viewer: Viewer, review: OpenedReview): Promise<RatingsView> {
  const { row } = review;
  // The mark that counts stands in place of the tech lead's one, the same as in the issued result.
  const admin = await readAdminRatings(store, { reviewId: row.id });
  const pairs = withAdminMarks(await readAllPairs(store, viewer, review), countedAdmin(row, admin));
  const isReady = review.facts.isIssued || canReadScore(viewer, row, review.facts);
  const marks = isReady ? effectiveMarks(await readCatalogPairs(store, viewer, review)) : [];
  const roleScores = isReady ? await coveredScores(store, review, marks) : [];
  const contributions =
    roleScores[review.role]?.percentage == null
      ? []
      : sharesOf({ ...review.catalog, role: review.role }, marks).map(
          ({ skillId, points, weight }) => ({
            id: skillId,
            points,
            missing: Math.max(0, weight - points),
          }),
        );
  return {
    contributions,
    ...headOf(review),
    skills: pairs.map((pair) => withoutWeight(pair)),
    changes: await markChanges(store, review),
    roleScores,
  };
}

/**
Both ratings of a person, drafts included. It is closed for the own rating, and for a person the administrator
checks until they have answered every skill.
*/
export function ratingsView(
  client: PrismaClient,
  viewer: Viewer,
  reviewId: string,
): Promise<RatingsView> {
  return asAdmin(client, viewer, async (store) => {
    const review = await lockReview(store, reviewId);
    const { row, facts } = review;
    refuseIf(isHeldBack(viewer, row, facts), HELD_BACK);
    refuseIf(!canReadGrade(viewer, row, facts), FOREIGN);
    await writeView(store, viewer.personId, { id: row.id, personId: row.personId });
    return viewOf(store, viewer, await withAdminAnswers(store, viewer, review));
  });
}
