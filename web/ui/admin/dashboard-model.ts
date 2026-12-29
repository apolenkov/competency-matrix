import type { PeopleListRow } from "../../contract/people.ts";
import type { RateAs } from "../../contract/person.ts";
import { RATING_MODE } from "../../contract/rating-mode.ts";
import { rateHref } from "../rate-href.ts";
import { analysisHref, FIRST_VIEW } from "./view-address.ts";

/**
Where a press on a person of the dashboard leads, and the word that says it.
*/
export interface MemberWay {
  readonly href: string;
  readonly action: "Оценить" | "Анализ" | "Карточка";
}

function rateWay(personId: string, rateAs: RateAs): MemberWay {
  return { href: rateHref(personId, rateAs), action: "Оценить" };
}

/**
Rated by themselves alone and not there yet: nothing to rate and nothing to compare.
*/
function isAwaitingSelf({ ratingMode, assessed, isIssued }: PeopleListRow): boolean {
  return ratingMode === RATING_MODE.selfOnly && assessed !== true && isIssued !== true;
}

function isDone({ assessed, isIssued, canRate, isLeadSent }: PeopleListRow): boolean {
  return isLeadSent === true || assessed === true || isIssued === true || canRate === false;
}

/**
A person without a rating is rated at once, one with nothing left to rate opens the analysis, and one
outside the assessment has only the card. Nobody rates themselves here, so the own row leads to the card as well.
*/
export function memberWay(row: PeopleListRow, viewerId: string): MemberWay {
  const { personId, reviewId, state } = row;
  const card = `/admin/person/${personId}`;
  // The own people of the viewer hide the review until every skill is answered on the sheet of the reviewer.
  const isOwnPerson = state === "hidden" && personId !== viewerId;
  if (isOwnPerson) return rateWay(personId, "reviewer");
  const isCardOnly = personId === viewerId || isAwaitingSelf(row);
  if (reviewId === null || isCardOnly) return { href: card, action: "Карточка" };
  return isDone(row)
    ? { href: analysisHref({ review: reviewId, view: FIRST_VIEW }), action: "Анализ" }
    : rateWay(personId, "administrator");
}

/**
Whether the person waits for a rating of the viewer, their own one or one in place of the lead.
*/
export function canRateNow(row: PeopleListRow, viewerId: string): boolean {
  const { action } = memberWay(row, viewerId);
  return action !== "Анализ" && action !== "Карточка";
}

// An issued result counts as a rating even where a main skill has no number: nobody is awaited any more.
function countedState(row: PeopleListRow, viewerId: string): boolean | null {
  if (row.isIssued === true) return true;
  const isWaiting = row.assessed === null && canRateNow(row, viewerId);
  return !isWaiting && row.assessed;
}

/**
The dashboard and the people list count a hidden report as waiting until the viewer rates them, and a person
with an issued result as rated. The viewer's own row stays outside the count.
*/
export function countedRows(
  rows: readonly PeopleListRow[],
  viewerId: string,
): readonly PeopleListRow[] {
  return rows.map((row) => ({ ...row, assessed: countedState(row, viewerId) }));
}

/**
The people still without a rating stand first: they are the work of the screen.
*/
export function waitingFirst(
  rows: readonly PeopleListRow[],
  viewerId: string,
): readonly PeopleListRow[] {
  function priority(row: PeopleListRow): number {
    if (canRateNow(row, viewerId)) return -1;
    const { action } = memberWay(row, viewerId);
    // A team member without a lead or a review is the team's own lead.
    return Number(action === "Карточка" && row.lead === null && row.team !== null);
  }
  return rows.toSorted((left, right) => priority(left) - priority(right));
}
