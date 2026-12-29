import type { TopicReason } from "../../src/logic/review/role-reasons.ts";
import type { WeakTopics } from "./group.ts";
import type { FilledCount } from "./person.ts";
import type { PairedSkill, Threshold } from "./result.ts";
import type { RoleScore } from "./role-scores.ts";
import type { OtherLead } from "./teams.ts";

export type PersonStage = "filling" | "waiting" | "talking" | "issued" | "reconsidering";

export interface PersonRow {
  readonly reviewId: string;
  readonly name: string;
  readonly roleName: string;
  /**
  Null in the viewer's own row, and while the viewer may not learn anything of this person.
  */
  readonly assignedLevel: string | null;
  /**
  Null in the viewer's own row, and while the viewer may not learn anything of the self-rating.
  */
  readonly stage: PersonStage | null;
  readonly pendingReason?: string;
  /**
  The self-rating: how many skills are filled. Null where the stage is.
  */
  readonly filled: FilledCount | null;
  /**
  When the person last did something; a day and a month in words, empty when nothing is done yet.
  */
  readonly lastMove: string;
  /**
  Null while the score would tell the viewer something hidden. After the issue it is the issued one.
  */
  readonly points: number | null;
  readonly level: string | null;
  readonly isPreliminary: boolean;
  readonly isRead: boolean;
}

export type Verdict = "above" | "below" | "match";

export type AnalysisRole = Pick<
  ComparedRole,
  "roleName" | "level" | "percentage" | "levelReason" | "meetsMinimum"
>;

export interface AdminRow extends PersonRow {
  readonly seniorProducts?: readonly string[];
  readonly matches?: readonly AnalysisRole[];
  readonly personId: string;
  /**
  The HR grade of the person, the same as in the list of people.
  */
  readonly grade: string | null;
  /**
  The level the dictionaries expect of that grade; null without a grade, and in the viewer's own row.
  */
  readonly gradeLevel: string | null;
  readonly isLevelMissing?: boolean;
  readonly reviewer: { readonly personId: string; readonly name: string } | null;
  /**
  The self-rating counts alone: nobody else is asked to rate this person.
  */
  readonly isSelfOnly: boolean;
  /**
  Every main skill has a number from the reviewer, the administrator or the sole self-rating.
  */
  readonly hasMainMarks: boolean;
  /**
  Set when the check of this period is not with the tech lead of the team the person stands in.
  */
  readonly otherLead: OtherLead | null;
  /**
  In how many skills of the role the two marks differ; null where the score is closed to the viewer.
  */
  readonly differences: number | null;
  /**
  The level by the skills against the HR grade; null where either is missing or closed to the viewer.
  */
  readonly verdict: Verdict | null;
}

export interface ReviewerChoice {
  readonly personId: string;
  readonly name: string;
  readonly isAdmin: boolean;
  /**
  How many people they check in this period.
  */
  readonly load: number;
}

interface Team {
  readonly id: string;
  readonly name: string;
  readonly leadId: string | null;
  readonly memberIds: readonly string[];
}

/**
One line of the journal; the text is ready for the screen and never holds a rating.
*/
export interface JournalEntry {
  readonly id: string;
  readonly who: string;
  readonly what: string;
  /**
  A day, a month and the time in words.
  */
  readonly at: string;
}

export interface AdminSheet {
  readonly period: {
    readonly checkpoint?: {
      readonly at: string | null;
      readonly count: number;
      readonly incomplete: number;
    };
    readonly id: string;
    readonly title: string;
  } | null;
  /**
  The day the results of the shown assessment were summed up, in words; null while it is open.
  */
  readonly closedOn: string | null;
  readonly thresholds: readonly Threshold[];
  readonly people: readonly AdminRow[];
  readonly reviewers: readonly ReviewerChoice[];
  readonly teams: readonly Team[];
  readonly topics: WeakTopics;
}

/**
A change of a sent mark.
*/
export interface MarkChange {
  readonly skillId: string;
  readonly who: string;
  readonly from: number | null;
  readonly to: number | null;
  readonly reason: string;
  readonly at: string;
}

export interface ComparedRole extends RoleScore {
  /**
  Percent of the role by the answers there are, the only number the screen shows; null without an answer.
  */
  readonly percentage: number | null;
  /**
  Null until everything is rated: every skill of the role has an answer, every main one a number of the
  tech lead or of the administrator in their place.
  */
  readonly meetsMinimum: boolean | null;
  /**
  What the percentage is made of; empty for a role without weights.
  */
  readonly reasons: readonly TopicReason[];
}

/**
The administrator looks at both ratings of a person; each look goes into the journal.
*/
export interface RatingsView {
  readonly reviewId: string;
  readonly personName: string;
  readonly roleName: string;
  readonly reviewerName: string;
  readonly periodTitle: string;
  readonly skills: readonly PairedSkill[];
  readonly contributions: readonly {
    readonly id: string;
    readonly points: number;
    readonly missing: number;
  }[];
  readonly changes: readonly MarkChange[];
  /**
  The points in every role of the period: the card of the person shows none of them.
  */
  readonly roleScores: readonly ComparedRole[];
}
