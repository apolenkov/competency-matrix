/**
The card of a person. Three different answers: for the person, for their tech lead, for the administrator.
*/
import type { JournalEntry } from "./admin.ts";
import type { ProductChanges } from "./product-edit.ts";
import type { RatingMode } from "./rating-mode.ts";
import type { OtherLead } from "./teams.ts";

/**
The state of the rating of a person: not started, sent, rated; hidden for whom the self-rating is closed and in
the viewer's own row.
*/
export type PersonState = "none" | "sent" | "rated" | "hidden";

/**
Whose sheet an administrator rates on: the one of the assigned reviewer, or their own in place of the reviewer.
*/
export type RateAs = "reviewer" | "administrator";

/**
How many skills of the role the self-rating has filled.
*/
export interface FilledCount {
  readonly done: number;
  readonly total: number;
}

/**
The state with the draft behind it: whoever has filled a part and sent nothing is not told "not started".
*/
export interface ShownState {
  readonly state: PersonState;
  /**
  Null when nothing is filled yet, once it is sent, and for whom the self-rating is closed.
  */
  readonly draft: FilledCount | null;
}

/**
What people see of themselves: no level, no rating and nothing of anybody else.
*/
export interface MyCard {
  readonly name: string;
  /**
  Only an administrator changes it.
  */
  readonly email: string | null;
  readonly team: string | null;
  readonly lead: string | null;
  readonly jobTitle: string | null;
  readonly grade: string | null;
}

/**
What a tech lead sees of their person before the journal: the same line the lead's list puts up.
*/
interface LeadPersonRow {
  readonly personId: string;
  readonly reviewId: string;
  readonly name: string;
  readonly jobTitle: string | null;
  /**
  When the tech lead has sent their own mark; nothing here says whether the person has sent theirs.
  */
  readonly ratedAt: string | null;
}

/**
A line of the list of the tech lead.
*/
export interface LeadTeamRow extends LeadPersonRow {
  /**
  Set when the person stands in a team of another tech lead.
  */
  readonly otherLead: OtherLead | null;
}

/**
What a tech lead sees of their person: nothing of the self-rating, not the role and not the grade.
*/
export interface LeadPersonView extends LeadTeamRow {
  readonly journal: readonly JournalEntry[];
}

/**
What is left to do before the person can sign in: name an address, hand over a link for the password, or both.
*/
export type SignInNeed = "none" | "email" | "link" | "emailAndLink";

export interface AdminRights {
  readonly isAdmin: boolean;
  /**
  How many times the rights have been changed: a card that has seen fewer changes decides nothing.
  */
  readonly changes: number;
  readonly signInNeed: SignInNeed;
}

export interface PersonView extends ShownState {
  readonly personId: string;
  /**
  The check of the open period; null without one and on the own card.
  */
  readonly reviewId: string | null;
  readonly name: string;
  /**
  The address the person signs in by; the administrator alone reads and changes it here.
  */
  readonly email: string | null;
  readonly isFemale: boolean;
  readonly products: readonly { readonly id: string; readonly name: string }[];
  readonly jobTitleId: string | null;
  readonly gradeId: string | null;
  readonly team: { readonly id: string; readonly name: string } | null;
  readonly leadName: string | null;
  /**
  Null on the own card: nobody decides how they are rated themselves.
  */
  readonly ratingMode: RatingMode | null;
  /**
  Null on the own card: nobody changes their own rights.
  */
  readonly rights: AdminRights | null;
  /**
  The person who checks the open period; null without a check and on the own card, as the review id.
  */
  readonly reviewerId: string | null;
  /**
  The role of the open period, the one every screen names and the result is counted by.
  */
  readonly role: string | null;
  /**
  The role the administrator has named: the next period opens with it.
  */
  readonly manualRole: string | null;
  /**
  Nothing of the analysis here: the level, the grade check, the points of the roles and the ratings
  live in the analysis alone, which reads them and records the look. The card reads no ratings at all.
  */
  readonly journal: readonly JournalEntry[];
}

interface Choice {
  readonly id: string;
  readonly name: string;
}

export interface PersonOptions {
  readonly products: readonly Choice[];
  readonly jobTitles: readonly Choice[];
  readonly grades: readonly Choice[];
  readonly teams: readonly Choice[];
  readonly roles: readonly string[];
  /**
  Every working person: a check of the open period can go to any of them.
  */
  readonly reviewers: readonly Choice[];
}

export interface PersonCard {
  readonly view: PersonView;
  readonly options: PersonOptions;
  /**
  The pair around the person in the list of people, so the head can step forward and back.
  */
  readonly prevId: string | null;
  readonly nextId: string | null;
  /**
  The team this person leads, when they lead one: its team field waits for another tech lead.
  */
  readonly leadsTeam: Choice | null;
}

/**
What the save of the card sends. The rights of an administrator are not here: they go by a request of their own.
*/
export interface PersonEdit {
  readonly personId: string;
  readonly name: string;
  readonly productChanges?: ProductChanges | undefined;
  readonly jobTitleId: string | null;
  readonly gradeId: string | null;
  readonly teamId: string | null;
  readonly manualRole: string | null;
  /**
  Empty takes the address away; absent keeps it as it is.
  */
  readonly email?: string | undefined;
  /**
  Absent keeps the gender of the words as it is.
  */
  readonly isFemale?: boolean | undefined;
  /**
  Absent keeps who rates the person as it is.
  */
  readonly ratingMode?: RatingMode | undefined;
  /**
  The mode the card showed when a new one was chosen on it.
  */
  readonly ratingModeWas?: RatingMode | undefined;
  /**
  Who checked when another reviewer was chosen on the card; null for nobody, absent without such a choice.
  */
  readonly reviewerWas?: string | null | undefined;
  /**
  The intended reviewer may already be in place if the second reply was lost.
  */
  readonly pickedReviewer?: string | undefined;
  /**
  The same press repeated after the card reply was lost.
  */
  readonly saveId?: string | undefined;
}
