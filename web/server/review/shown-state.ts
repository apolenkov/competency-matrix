/**
The state of a person in the open period. The card, the list of people and the teams ask here, so one person
is in one state on every screen.
*/
import { canReadGrade, type Viewer } from "../../../src/logic/review/access.ts";
import { isSelfSent, stageOf } from "../../../src/logic/review/stage.ts";
import type { PersonStage } from "../../contract/admin.ts";
import type { FilledCount, ShownState } from "../../contract/person.ts";
import { adminSentSkills } from "../store/admin-ratings.ts";
import type { Store } from "../store/database.ts";
import { countedAdmin, isByAdmin, type OpenedReview } from "../store/reviews.ts";

/**
The review with the answers the administrator has sent in place of the tech lead, so its stage follows the marks
that count. They are read only for whom the rules give the grade: for anybody else the review stays as it is.
*/
export async function withAdminAnswers(
  store: Store,
  viewer: Viewer,
  review: OpenedReview,
): Promise<OpenedReview> {
  const { row, facts } = review;
  if (!canReadGrade(viewer, row, facts)) return review;
  const sent = await adminSentSkills(store, { reviewId: row.id });
  const adminSent = new Set(countedAdmin(row, [...sent]));
  return { ...review, facts: { ...facts, adminSent } };
}

/**
The stage of the period as every screen names it; the review comes from withAdminAnswers. Null while the viewer
may not learn anything of this person, and always for their own check: the stage would tell of the tech lead.
*/
export function shownStage(viewer: Viewer, { row, facts }: OpenedReview): PersonStage | null {
  return canReadGrade(viewer, row, facts) ? stageOf(facts) : null;
}

/**
Only the skills required by the frozen role contribute to progress.
*/
export function selfFilled({ facts: { filled, skillIds } }: OpenedReview): FilledCount {
  const sheetIds = new Set(skillIds);
  const done = new Set(filled.filter(({ side }) => side === "SELF").map(({ skillId }) => skillId));
  return { done: done.intersection(sheetIds).size, total: sheetIds.size };
}

/**
The role every screen names: the one of the open period, which the points and the result are counted by.
Without a review it is the role the next period would take. Nobody finds their own role here.
*/
export function shownRole(
  viewer: Viewer,
  person: { readonly id: string; readonly nextRole: string | null },
  review: OpenedReview | null,
): string | null {
  if (person.id === viewer.personId) return null;
  return review === null ? person.nextRole : review.row.role;
}

export const NOT_STARTED: ShownState = { state: "none", draft: null };
const HIDDEN: ShownState = { state: "hidden", draft: null };

function draftOf(filled: FilledCount): ShownState {
  return filled.done === 0 ? NOT_STARTED : { state: "none", draft: filled };
}

/**
Nothing for somebody blind to the self-rating, nor for the person themselves.
*/
export async function readShownState(
  store: Store,
  viewer: Viewer,
  review: OpenedReview,
): Promise<ShownState> {
  return shownState(viewer, await withAdminAnswers(store, viewer, review));
}

export function shownState(viewer: Viewer, review: OpenedReview): ShownState {
  const { row, facts } = review;
  if (!canReadGrade(viewer, row, facts)) return HIDDEN;
  if (!isSelfSent(facts)) return draftOf(selfFilled(review));
  return { state: stageOf(facts) === "waiting" ? "sent" : "rated", draft: null };
}

// Only for visible reviews. No values or notes from either draft leave the server.
/**
What is missing, in the words of an open period and of a closed one, where nobody is awaited any more.
*/
const PENDING = {
  talk: { open: "ждёт разговора", closed: "итог не выдан" },
  lead: { open: "ждёт оценки лида", closed: "нет оценки лида" },
  admin: { open: "ждёт оценки администратора", closed: "нет оценки администратора" },
  blank: { open: "самооценка не начата", closed: "самооценка не начата" },
  both: { open: "обе оценки в работе", closed: "обе оценки не отправлены" },
  own: { open: "самооценка в работе", closed: "самооценка не отправлена" },
} as const;

/**
Who is still to rate the person once the self-rating is sent.
*/
function awaited({ row }: OpenedReview): "admin" | "lead" {
  return isByAdmin(row) ? "admin" : "lead";
}

function pendingPart(review: OpenedReview): keyof typeof PENDING {
  const { facts } = review;
  if (stageOf(facts) === "talking") return "talk";
  if (isSelfSent(facts)) return awaited(review);
  if (selfFilled(review).done === 0) return "blank";
  const isLeadDraft = facts.filled.some((mark) => mark.side === "LEAD" && !mark.isSent);
  return isLeadDraft ? "both" : "own";
}

export function pendingAssessment(review: OpenedReview): string {
  const words = PENDING[pendingPart(review)];
  return review.row.period.closedAt === null ? words.open : words.closed;
}
