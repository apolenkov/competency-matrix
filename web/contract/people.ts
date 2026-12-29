/**
The list of people, the journal filter and what was deleted. Only the administrator gets them.
*/
import type { AdminSheet } from "./admin.ts";
import type { ShownState } from "./person.ts";
import type { RatingMode } from "./rating-mode.ts";

export interface ListedRole {
  readonly name: string;
  readonly catalogIndex: number | null;
  readonly level: string | null;
  readonly points: number | null;
  readonly reason: string | null;
  readonly nextLevel: string | null;
  readonly missing: number | null;
  readonly skills: readonly string[];
}
/**
The two ratings of a person side by side, each as the points of the role by itself.
*/
export interface RatingSides {
  readonly ownPoints: number | null;
  readonly isOwnSent: boolean;
  /**
  Nobody but the person is asked to rate them.
  */
  readonly isAlone: boolean;
  /**
  The marks of the tech lead, or of the administrator in their place.
  */
  readonly leadPoints: number | null;
}

export interface PeopleListRow extends ShownState {
  /**
  Null in the own row: nobody learns how they are rated from the list, as from the card.
  */
  readonly ratingMode: RatingMode | null;
  /**
  Null in a hidden row and without a review to show.
  */
  readonly sides: RatingSides | null;
  readonly lead: { readonly id: string; readonly name: string } | null;
  readonly roles: readonly ListedRole[];
  readonly reviewId: string | null;
  /**
  The row tells of a closed assessment: nobody is awaited in it.
  */
  readonly isClosed: boolean;
  readonly assessed: boolean | null;
  readonly pendingReason?: string;
  readonly isLeadSent: boolean | null;
  /**
  Whether the viewer may still rate: false only for the assigned reviewer who has answered every skill.
  Null in a hidden row and without a review to show.
  */
  readonly canRate: boolean | null;
  /**
  Whether the result is issued. Null in a hidden row and without a review to show: a hidden row tells
  nothing of an issue.
  */
  readonly isIssued: boolean | null;

  readonly personId: string;
  readonly name: string;
  readonly isFemale: boolean;
  readonly isAdmin: boolean;
  readonly jobTitle: string | null;
  readonly grade: string | null;
  readonly products: readonly { readonly id: string; readonly name: string }[];
  readonly team: string | null;
  /**
  The role of the open period, or of the last closed one while none is open.
  */
  readonly role: string | null;
}

export interface PeopleList {
  readonly period: AdminSheet["period"];
  /**
  No assessment is open, and the analysis holds the results of the last one.
  */
  readonly hasPastResults: boolean;
  readonly rows: readonly PeopleListRow[];
}

export type TrashKind = "team" | "role" | "skill" | "person" | "dictionary";

export interface TrashEntry {
  readonly id: string;
  readonly kind: TrashKind;
  readonly name: string;
  /**
  A day and a month in words.
  */
  readonly deletedOn: string;
}
