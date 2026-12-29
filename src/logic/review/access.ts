/**
Who may read which ratings of one review and who may take a sending back. The server asks the database only for
what is allowed here.
*/

import { type FilledSkill, type ReviewFacts, sentBy, stageOf } from "./stage.ts";
import { canHostTalk } from "./talk-host.ts";

/**
How a person relates to one review. A person with several roles gets the strictest: self, reviewer, admin.
*/
export type Relation = "self" | "reviewer" | "admin" | "none";

export interface Viewer {
  readonly personId: string;
  readonly isAdmin: boolean;
}

export interface Parties {
  readonly personId: string;
  readonly reviewerId: string | null;
}

export interface ReviewState {
  readonly facts: ReviewFacts;
  readonly isClosed: boolean;
  /**
  Who has been shown the self-rating: it stays so when their rights are taken away.
  */
  readonly selfReaderIds: readonly string[];
}

/**
"all" includes drafts; a set names the only skills that may be read, an empty set means nothing.
*/
type Skills = "all" | ReadonlySet<string>;

export interface Readable {
  readonly self: Skills;
  readonly lead: Skills;
}

const NOTHING: ReadonlySet<string> = new Set();

export function relationTo(viewer: Viewer, { personId, reviewerId }: Parties): Relation {
  if (viewer.personId === personId) return "self";
  if (viewer.personId === reviewerId) return "reviewer";
  return viewer.isAdmin ? "admin" : "none";
}

/**
The only tech lead who ever reads a self-rating: an administrator who has personally sent an answer for every
skill. What a former tech lead has sent does not count, nor do loaded ratings without an author.
*/
function hasAnsweredAll(viewer: Viewer, { skillIds, filled }: ReviewFacts): boolean {
  if (!viewer.isAdmin) return false;
  const own = filled.filter(
    (row) => row.side === "LEAD" && row.isSent && row.authorId === viewer.personId,
  );
  const answered = new Set(own.map(({ skillId }) => skillId));
  return skillIds.every((id) => answered.has(id));
}

/**
An administrator who checks this person and has not answered every skill yet: nothing of the self-rating reaches
them, and they neither lead the talk nor look at the analysis of this person.
*/
export function isHeldBack(viewer: Viewer, parties: Parties, facts: ReviewFacts): boolean {
  const isChecking = viewer.isAdmin && relationTo(viewer, parties) === "reviewer";
  return isChecking && !hasAnsweredAll(viewer, facts);
}

function canReviewerReadSelf(viewer: Viewer, facts: ReviewFacts): boolean {
  // Only a tech lead who leads the talk themselves needs the self-rating, and only from its start.
  return viewer.isAdmin
    ? hasAnsweredAll(viewer, facts)
    : facts.isTalkOpen && canHostTalk(viewer, "reviewer");
}

/**
Whether anything that depends on the self-rating may reach the viewer: values, the fact of sending, scores.
*/
export function canReadSelf(viewer: Viewer, parties: Parties, facts: ReviewFacts): boolean {
  const relation = relationTo(viewer, parties);
  return relation === "reviewer" ? canReviewerReadSelf(viewer, facts) : relation !== "none";
}

/**
Whether the grade may reach the viewer: the assigned and the calculated level, the score, the marks of the tech
lead and the issued result. Nobody ever reads their own, before the issue or after it, whatever their other roles.
*/
export function canReadGrade(viewer: Viewer, parties: Parties, facts: ReviewFacts): boolean {
  return relationTo(viewer, parties) !== "self" && canReadSelf(viewer, parties, facts);
}

/**
The score of a review before its issue: both sides have sent, and the viewer may read the grade.
*/
export function canReadScore(viewer: Viewer, parties: Parties, facts: ReviewFacts): boolean {
  return canReadGrade(viewer, parties, facts) && stageOf(facts) === "talking";
}

/**
The employee never reads the live ratings of the tech lead, not even after the issue: they see the issued copy.
The tech lead learns nothing of the self-rating, neither a value nor the fact of sending, unless canReadSelf says so.
*/
export function readableRatings(viewer: Viewer, parties: Parties, facts: ReviewFacts): Readable {
  switch (relationTo(viewer, parties)) {
    case "self": {
      return { self: "all", lead: NOTHING };
    }
    case "reviewer": {
      const self = canReviewerReadSelf(viewer, facts) ? sentBy(facts, "SELF") : NOTHING;
      return { self, lead: "all" };
    }
    case "admin": {
      return { self: "all", lead: "all" };
    }
    case "none": {
      return { self: NOTHING, lead: NOTHING };
    }
  }
}

/**
Only reviewers send manually. Their right to recall must not reveal employee activity.
Whoever has already read the self-rating cannot.
*/
export function canRecallSending(
  viewer: Viewer,
  side: FilledSkill["side"],
  { facts, isClosed, selfReaderIds }: ReviewState,
): boolean {
  if (side === "SELF") return false;
  const isFrozen = isClosed || facts.isTalkOpen || facts.isIssued;
  const hasRead = selfReaderIds.includes(viewer.personId) || hasAnsweredAll(viewer, facts);
  return !isFrozen && sentBy(facts, side).size > 0 && !hasRead;
}
