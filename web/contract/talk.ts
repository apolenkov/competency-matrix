import type { PairedSkill, Score, SkillRequest } from "./result.ts";

/**
The talk before the issue, and again after an accepted request; for whoever leads it.
*/
export interface TalkSheet {
  readonly reviewId: string;
  readonly personName: string;
  readonly roleName: string;
  readonly reviewerName: string;
  readonly periodTitle: string;
  readonly score: Score;
  readonly assignedLevel: string;
  /**
  Topics where both ratings are the highest: the talk starts with them.
  */
  readonly strongTopics: readonly string[];
  readonly pairCount: number;
  readonly equalCount: number;
  /**
  The employee rated above the tech lead; the heaviest skills first.
  */
  readonly toDiscuss: readonly PairedSkill[];
  readonly leadAbove: readonly PairedSkill[];
  /**
  Skills the tech lead has not rated: the score is preliminary because of them.
  */
  readonly unratedCount: number;
  readonly agreement: string;
  readonly requests: readonly SkillRequest[];
  readonly canIssue: boolean;
}
