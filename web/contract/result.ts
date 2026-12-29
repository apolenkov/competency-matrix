/**
What those who may read the grade see of a result. The employee it is about is not among them.
*/
import type { Growth } from "../../src/logic/review/growth.ts";
import type { Rating } from "./sheet.ts";

export interface Score {
  /**
  Out of 1000, one decimal place, exactly as evaluateRole gives it.
  */
  readonly points: number;
  /**
  Null while the calculation gives no grade.
  */
  readonly level: string | null;
  /**
  Some skills have one rating of two.
  */
  readonly isPreliminary: boolean;
}

export interface Threshold {
  readonly level: string;
  /**
  Points out of 1000.
  */
  readonly from: number;
}

export interface PairedSkill {
  readonly id: string;
  readonly name: string;
  readonly topic: string;
  /**
  A whole mark; a workbook of an earlier period may hold a fraction.
  */
  readonly self: number | null;
  readonly selfNote: string;
  readonly lead: number | null;
  readonly leadNote: string;
}

/**
Settled: it was accepted and a new result is issued, so the skill is closed again.
*/
export type RequestState = "asked" | "accepted" | "declined" | "settled";

export interface SkillRequest {
  readonly id: string;
  readonly skillId: string;
  readonly name: string;
  readonly example: string;
  readonly state: RequestState;
  readonly reply: string;
  /**
  A request of the administrator to the tech lead; the employee gets none of these.
  */
  readonly byAdmin: boolean;
}

/**
Built only from the issued copy and the requests, never from the live ratings of the tech lead.
*/
export interface ResultSheet {
  readonly reviewId: string;
  readonly personName: string;
  readonly roleName: string;
  readonly reviewerName: string;
  readonly periodTitle: string;
  readonly issuedOn: string;
  /**
  1 for the first result of the period, 2 after a reconsideration.
  */
  readonly number: number;
  readonly score: Score;
  readonly thresholds: readonly Threshold[];
  readonly assignedLevel: string;
  readonly agreement: string;
  readonly isRead: boolean;
  readonly growth: Growth;
  readonly skills: readonly PairedSkill[];
  /**
  Points the skills would add where the tech lead rated above the employee.
  */
  readonly leadAbove: { readonly count: number; readonly points: number };
  readonly requests: readonly SkillRequest[];
}

/**
A new mark after the sending; the reason stays in the history.
*/
export interface Correction {
  readonly skillId: string;
  readonly value: Rating;
  readonly reason: string;
}
