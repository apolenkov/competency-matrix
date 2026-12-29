/**
Who may not change the tech lead of a review, and when the tech lead no longer changes.
*/
import type { ReviewState } from "./access.ts";

export interface ReviewerChange {
  readonly actorId: string;
  readonly personId: string;
  readonly from: string | null;
  readonly to: string | null;
}

/**
An administrator changes neither the check of their own rating nor one they do or would do: otherwise a blind
tech lead could step aside, read the self-rating and come back.
*/
export function isOwnCheck({ actorId, personId, from, to }: ReviewerChange): boolean {
  return [personId, from, to].includes(actorId);
}

export function isReviewerFrozen({ facts, isClosed }: ReviewState): boolean {
  return isClosed || facts.isIssued || facts.isTalkOpen;
}
