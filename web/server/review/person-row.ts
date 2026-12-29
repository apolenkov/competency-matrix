/**
One person in the list of the administrator.
*/
import { canReadGrade, canReadScore, type Viewer } from "../../../src/logic/review/access.ts";
import { type ReviewScore, scoreOf } from "../../../src/logic/review/score.ts";
import type { PersonRow } from "../../contract/admin.ts";
import type { Store } from "../store/database.ts";
import { lastOwnChange } from "../store/ratings.ts";
import { readRequests } from "../store/requests.ts";
import { type IssuedCopy, lastResult } from "../store/results.ts";
import type { OpenedReview } from "../store/reviews.ts";
import { basisOf, readCountedPairs, type WeighedPair } from "./pairs.ts";
import { pendingAssessment, selfFilled, shownStage, withAdminAnswers } from "./shown-state.ts";
import { dayOf } from "./wording.ts";

export interface SeenPerson {
  readonly row: PersonRow;
  /**
  Null while the score is closed to the viewer: the means of the topics would give the same away.
  */
  readonly pairs: readonly WeighedPair[] | null;
}

interface Seen {
  readonly score: ReviewScore;
  readonly pairs: readonly WeighedPair[];
}

/**
After the issue the issued numbers; before it, only those whom the rules let in.
*/
async function seenRatings(
  store: Store,
  { viewer, review }: { readonly viewer: Viewer; readonly review: OpenedReview },
  last: IssuedCopy | null,
): Promise<Seen | null> {
  if (last !== null) return { score: last.content.score, pairs: last.content.skills };
  if (!canReadScore(viewer, review.row, review.facts)) return null;
  const pairs = await readCountedPairs(store, viewer, review);
  return { score: scoreOf(basisOf(review), pairs), pairs };
}

/**
The latest of what the employee did: rated, read the result, asked for a reconsideration.
*/
async function lastMoveOf(
  store: Store,
  reviewId: string,
  last: IssuedCopy | null,
): Promise<string> {
  const requests = await readRequests(store, reviewId);
  const moves = [
    await lastOwnChange(store, reviewId),
    last?.readAt ?? null,
    ...requests.filter(({ byAdmin }) => !byAdmin).map(({ askedAt }) => askedAt),
  ].flatMap((move) => (move === null ? [] : move.getTime()));
  return moves.length === 0 ? "" : dayOf(new Date(Math.max(...moves)));
}

const HIDDEN = { points: null, level: null, isPreliminary: false };

/**
Nobody finds their own role here, as on their own card.
*/
function roleNameFor(viewer: Viewer, { personId, role }: OpenedReview["row"]): string {
  return viewer.personId === personId ? "" : role;
}

function headOf(
  viewer: Viewer,
  { row }: OpenedReview,
): Pick<PersonRow, "reviewId" | "name" | "roleName"> {
  return { reviewId: row.id, name: row.person.name, roleName: roleNameFor(viewer, row) };
}

/**
The viewer themselves, or a person whose self-rating they may not learn of yet: not even the stage.
*/
function closedRow(viewer: Viewer, review: OpenedReview): SeenPerson {
  const closed = { assignedLevel: null, stage: null, filled: null, lastMove: "", isRead: false };
  return { row: { ...headOf(viewer, review), ...closed, ...HIDDEN }, pairs: null };
}

/**
Whether the screen shows scores. "skip" reads neither ratings nor the issued result, so there is no look to
keep; the score, the last move and the reading of the result are then left empty.
*/
export type Scores = "read" | "skip";

interface Look {
  readonly last: IssuedCopy | null;
  readonly seen: Seen | null;
  readonly lastMove: string;
}

async function lookAt(
  store: Store,
  { viewer, scores }: { readonly viewer: Viewer; readonly scores: Scores },
  review: OpenedReview,
): Promise<Look> {
  if (scores === "skip") return { last: null, seen: null, lastMove: "" };
  const last = await lastResult(store, review.row.id);
  const seen = await seenRatings(store, { viewer, review }, last);
  return { last, seen, lastMove: await lastMoveOf(store, review.row.id, last) };
}

function pending(
  review: OpenedReview,
  stage: PersonRow["stage"],
): Pick<PersonRow, "pendingReason"> {
  return stage !== null && ["filling", "waiting", "talking"].includes(stage)
    ? { pendingReason: pendingAssessment(review) }
    : {};
}

export async function seenPerson(
  store: Store,
  { viewer, scores }: { readonly viewer: Viewer; readonly scores: Scores },
  opened: OpenedReview,
): Promise<SeenPerson> {
  // The issued result holds the grade: whom the rules keep from it, the database is not asked for it.
  if (!canReadGrade(viewer, opened.row, opened.facts)) return closedRow(viewer, opened);
  const review = await withAdminAnswers(store, viewer, opened);
  const { row } = review;
  const { last, seen, lastMove } = await lookAt(store, { viewer, scores }, review);
  const stage = shownStage(viewer, review);
  return {
    row: {
      ...headOf(viewer, review),
      assignedLevel: row.assignedLevel,
      stage,
      ...pending(review, stage),
      filled: selfFilled(review),
      lastMove,
      ...(seen?.score ?? HIDDEN),
      isRead: last !== null && last.readAt !== null,
    },
    pairs: seen?.pairs ?? null,
  };
}
