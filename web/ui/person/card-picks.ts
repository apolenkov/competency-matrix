/**
The two choices of the card that other administrators move under an open form: who rates the person and who
checks them. A field nobody has touched follows the card; a touched one remembers where the change began.
*/
import { RATING_MODE, type RatingMode } from "../../contract/rating-mode.ts";

export interface CardPicks {
  /**
  Null while the field is untouched.
  */
  readonly pickedMode: RatingMode | null;
  /**
  The mode the editing started from; null on the own card, which has no such choice.
  */
  readonly ratingModeWas: RatingMode | null;
  readonly pickedReviewer: string | null;
  /**
  Who checked when the choice was made; null while the field is untouched.
  */
  readonly reviewerWas: string | null;
}

export function startedPicks(current: RatingMode | null): CardPicks {
  return { pickedMode: null, ratingModeWas: current, pickedReviewer: null, reviewerWas: null };
}

export function afterCard(picks: CardPicks, reviewerWas: string): CardPicks {
  return { ...picks, reviewerWas, ratingModeWas: picks.pickedMode ?? picks.ratingModeWas };
}

export function shownMode(current: RatingMode | null, { pickedMode }: CardPicks): RatingMode {
  return pickedMode ?? current ?? RATING_MODE.withLead;
}

/**
Going back to what the card held all along is no choice; against another administrator's change it is one.
*/
export function pickMode(
  current: RatingMode | null,
  { ratingModeWas }: CardPicks,
  next: RatingMode,
): RatingMode | null {
  return next === current && next === ratingModeWas ? null : next;
}

export function modeEdit({ pickedMode, ratingModeWas }: CardPicks): {
  readonly ratingMode?: RatingMode;
  readonly ratingModeWas?: RatingMode;
} {
  const isKept = pickedMode === null || ratingModeWas === null;
  return isKept ? {} : { ratingMode: pickedMode, ratingModeWas };
}

export function shownReviewer(current: string, { pickedReviewer }: CardPicks): string {
  return pickedReviewer ?? current;
}

/**
The same rule as for the mode. The empty string is "nobody checks".
*/
export function pickReviewer(
  current: string,
  { reviewerWas }: CardPicks,
  next: string,
): Pick<CardPicks, "pickedReviewer" | "reviewerWas"> {
  const was = reviewerWas ?? current;
  const isUntouched = next === current && next === was;
  return isUntouched
    ? { pickedReviewer: null, reviewerWas: null }
    : { pickedReviewer: next, reviewerWas: was };
}

/**
What the save of the card says of the reviewer shown, so that another administrator's choice stops it before
anything moves. Only a choice that a second request will follow says it.
*/
export function reviewerEdit(
  current: string,
  { pickedReviewer, reviewerWas }: CardPicks,
  isByLead: boolean,
): { readonly reviewerWas?: string | null; readonly pickedReviewer?: string } {
  if (!isByLead || pickedReviewer === null || pickedReviewer === current) return {};
  const seen = reviewerWas ?? current;
  return { reviewerWas: seen === "" ? null : seen, pickedReviewer };
}
