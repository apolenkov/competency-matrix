import type { Viewer } from "../../../src/logic/review/access.ts";
import { isOwnCheck, isReviewerFrozen } from "../../../src/logic/review/reviewer-change.ts";
import { RATING_MODE, type RatingMode } from "../../contract/rating-mode.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { refuseIf } from "../refusal.ts";
import type { Store } from "../store/database.ts";
import { claimLeadDrafts, removeLeadDrafts } from "../store/drafts.ts";
import { hasReadSelf, writeDecision } from "../store/journal.ts";
import { type Assignment, isActivePerson, writeReviewer } from "../store/people.ts";
import { currentReviewOf, lockReview, type OpenedReview, stateOf } from "../store/reviews.ts";
import { lockTeams, teamLeadsOf } from "../store/teams.ts";
import { asAdmin } from "./work.ts";

/**
Gives the review to another tech lead. The sent ratings and the drafts stay with their authors.
*/
async function reassign(
  store: Store,
  assignment: Assignment,
  { row }: OpenedReview,
): Promise<ReviewerChange> {
  await claimLeadDrafts(store, row.id, row.reviewerId);
  await writeReviewer(store, row.id, assignment);
  return {
    reviewId: row.id,
    fromReviewerId: row.reviewerId,
    toReviewerId: assignment.reviewerId,
  };
}

/**
An automatic move of the check to the tech lead of a team, or to nobody.
*/
async function passTo(
  store: Store,
  review: OpenedReview,
  reviewerId: string | null,
): Promise<ReviewerChange> {
  await refuseReader(store, review, reviewerId);
  return reassign(store, { reviewerId, isNamed: false }, review);
}

const OWN_CHECK =
  "Проверяющий здесь вы или оценивают вас. Такое меняет другой администратор: никто не назначает проверку себе";

/**
Nobody above a person who leads their own team.
*/
async function ownLeadOf(store: Store, actorId: string): Promise<string | null> {
  const leads = await teamLeadsOf(store, [actorId]);
  const lead = leads.get(actorId) ?? null;
  return lead === actorId ? null : lead;
}

/**
Does a change of teams or people and refuses it when the administrator's own tech lead has become another one,
whatever the way: another team, no team, a deleted or a returned one.
*/
export async function keepOwnLead<T>(
  store: Store,
  actorId: string,
  change: () => Promise<T>,
): Promise<T> {
  const before = await ownLeadOf(store, actorId);
  const result = await change();
  refuseIf(before !== (await ownLeadOf(store, actorId)), OWN_CHECK);
  return result;
}

export function refuseOwnCheck(
  actorId: string,
  { row }: OpenedReview,
  { to, isTransfer }: { readonly to: string | null; readonly isTransfer?: boolean },
): void {
  const { personId, reviewerId: from } = row;
  const message =
    isTransfer && actorId === to
      ? "Вы лид этой команды. Перевести человека к вам может другой администратор"
      : OWN_CHECK;
  refuseIf(isOwnCheck({ actorId, personId, from, to }), message);
}

async function refuseReader(
  store: Store,
  { row }: OpenedReview,
  reviewerId: string | null,
): Promise<void> {
  const hasRead = reviewerId !== null && (await hasReadSelf(store, row.id, reviewerId));
  refuseIf(hasRead, "Этот человек уже видел самооценку и не может стать проверяющим в этой оценке");
}

export interface ReviewerChange {
  readonly reviewId: string;
  readonly fromReviewerId: string | null;
  readonly toReviewerId: string | null;
}

interface Move {
  readonly actorId: string;
  readonly personId: string;
  /**
  The tech lead of the team the person was in, and of the team they are in now.
  */
  readonly fromLead: string | null;
  readonly toLead: string | null;
  readonly isTransfer: boolean;
}

function hasSeparateReviewer({ row }: OpenedReview, { isTransfer, toLead }: Move): boolean {
  const isVacantDestination = isTransfer && toLead === null;
  return !isVacantDestination && row.reviewerId !== null && row.isNamed;
}

function shouldKeepReviewer({ toLead, isTransfer, personId }: Move, review: OpenedReview): boolean {
  const isVacant = toLead === null && !isTransfer;
  return toLead === personId || isVacant || isReviewerFrozen(stateOf(review));
}

/**
Who would check the person after the move; undefined when the move leaves the check alone.
*/
function nextReviewer(review: OpenedReview, move: Move): string | null | undefined {
  const { personId, fromLead, toLead } = move;
  const { reviewerId } = review.row;
  const next = toLead === personId ? null : toLead;
  const isKept = hasSeparateReviewer(review, move) && reviewerId !== fromLead;
  return reviewerId === next || isKept ? undefined : next;
}

/**
Whether the administrator is refused when they take the person into a team they lead themselves: the screen
does not offer what followLead refuses.
*/
export function isClosedToOwnTeam(review: OpenedReview, actorId: string): boolean {
  const { personId, reviewerId: from, person } = review.row;
  const fromLead = person.team?.lead?.id ?? null;
  const to = nextReviewer(review, {
    actorId,
    personId,
    fromLead,
    toLead: actorId,
    isTransfer: true,
  });
  return to !== undefined && isOwnCheck({ actorId, personId, from, to });
}

async function passOnMove(
  store: Store,
  review: OpenedReview,
  move: Move,
): Promise<ReviewerChange | undefined> {
  const { actorId, isTransfer } = move;
  const next = nextReviewer(review, move);
  if (next === undefined) return;
  // Before the state of the review: the refusal must not tell a blind tech lead how far it has gone.
  refuseOwnCheck(actorId, review, { to: next, isTransfer });
  if (hasSeparateReviewer(review, move) || shouldKeepReviewer(move, review)) return;
  return passTo(store, review, next);
}

/**
A separate assignment follows the person across teams with leads. Joining a team without a lead
clears the open check, unlike a vacancy in the current team or leaving for no team.
A started talk or an issued result keeps its reviewer.
*/
export async function followLead(store: Store, move: Move): Promise<ReviewerChange | undefined> {
  // Renaming a team changes nobody's reviewer, so its lead may do it whatever they check themselves.
  const isLeadSame = move.toLead === move.fromLead;
  if (isLeadSame && (!move.isTransfer || move.toLead === move.personId)) return;
  const current = await currentReviewOf(store, move.personId);
  if (current?.row.person.ratingMode !== RATING_MODE.withLead) return;
  return passOnMove(store, await lockReview(store, current.row.id), move);
}

interface ModeChange {
  readonly personId: string;
  readonly ratingMode: RatingMode;
  /**
  The open review locked before the new mode; null for a person who was not rated then.
  */
  readonly held: OpenedReview | null;
}

async function lockedCurrent(store: Store, personId: string): Promise<OpenedReview | null> {
  const current = await currentReviewOf(store, personId);
  return current === null ? null : lockReview(store, current.row.id);
}

/**
Moves the open check after a change of who rates the person: the lead of the team takes it back, and
in the other modes nobody holds it. The mode is written by then.
*/
export async function followMode(
  store: Store,
  actorId: string,
  { personId, ratingMode, held }: ModeChange,
): Promise<ReviewerChange | undefined> {
  const review = held ?? (await lockedCurrent(store, personId));
  if (review === null) return;
  const { row } = review;
  const lead = row.person.team?.lead?.id ?? null;
  // The administrator who leads the team names a reviewer by hand: nobody takes a check themselves.
  const isByLead = ratingMode === RATING_MODE.withLead;
  const next = isByLead && lead !== personId && lead !== actorId ? lead : null;
  if (next === row.reviewerId) return;
  refuseOwnCheck(actorId, review, { to: next });
  return passTo(store, review, next);
}

export const STALE_REVIEWER = "Проверяющего уже сменил другой администратор. Обновите карточку";

interface Choice {
  readonly reviewId: string;
  readonly reviewerId: string;
  /**
  Who the choice was made over; null for nobody.
  */
  readonly reviewerWas: string | null;
}

/**
A reviewer named by hand: the only way that removes what others have not sent.
*/
async function nameReviewer(
  store: Store,
  assignment: Assignment & { readonly reviewerId: string },
  { review, actorId }: { readonly review: OpenedReview; readonly actorId: string },
): Promise<void> {
  const change = await reassign(store, assignment, review);
  await removeLeadDrafts(store, review.row.id, assignment.reviewerId);
  const targetId = review.row.personId;
  await writeDecision(store, { actorId, action: "CHANGE_REVIEWER", targetId, ...change });
}

export function assignReviewer(
  client: PrismaClient,
  viewer: Viewer,
  { reviewId, reviewerId, reviewerWas }: Choice,
): Promise<void> {
  return asAdmin(client, viewer, async (store) => {
    await lockTeams(store);
    const review = await lockReview(store, reviewId);
    const { row, facts } = review;
    refuseIf(row.period.closedAt !== null, "Итоги уже подведены");
    refuseIf(row.personId === reviewerId, "Человек не может проверять сам себя");
    // Before the mode: about one's own check the answer is the same whatever the mode.
    if (row.personId === viewer.personId) {
      refuseOwnCheck(viewer.personId, review, { to: reviewerId });
    }
    refuseIf(row.person.ratingMode !== RATING_MODE.withLead, "Этого человека оценивают без лида");
    refuseIf(!(await isActivePerson(store, reviewerId)), "Такого человека нет среди действующих");
    const isNamed = reviewerId !== row.person.team?.lead?.id;
    const isSame = row.reviewerId === reviewerId;
    if (isSame && (isNamed || !row.isNamed)) return;
    refuseIf(!isSame && row.reviewerId !== reviewerWas, STALE_REVIEWER);
    refuseOwnCheck(viewer.personId, review, { to: reviewerId });
    refuseIf(facts.isIssued, "Итог уже выдан");
    refuseIf(facts.isTalkOpen, "Разговор начат, проверяющего не меняют");
    if (isSame) return writeReviewer(store, reviewId, { reviewerId, isNamed });
    await refuseReader(store, review, reviewerId);
    await nameReviewer(store, { reviewerId, isNamed }, { review, actorId: viewer.personId });
  });
}
