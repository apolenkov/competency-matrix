/**
The screens of the teams. Only the administrator gets them.
*/
import type { ShownState } from "./person.ts";

/**
The team a person stands in and its tech lead, when somebody else checks the person in this period: the check
keeps the reviewer it was given, whatever the team says.
*/
export interface OtherLead {
  readonly teamName: string;
  readonly leadName: string;
}

export interface TeamListRow {
  readonly id: string;
  readonly name: string;
  readonly leadName: string | null;
  readonly members: number;
  /**
  Members rated in the open period.
  */
  readonly assessed: number;
}

interface TeamMember extends ShownState {
  readonly personId: string;
  readonly name: string;
  readonly jobTitle: string | null;
  readonly grade: string | null;
  readonly role: string | null;
  readonly isFemale: boolean;
  readonly isLead: boolean;
}

export interface TeamView {
  readonly id: string;
  readonly name: string;
  readonly leadId: string | null;
  readonly members: readonly TeamMember[];
}

export interface PersonChoice {
  readonly personId: string;
  readonly name: string;
}

interface FreePerson extends PersonChoice {
  readonly role: string | null;
}

/**
The screen of the teams: each with its people, the people without a team and everyone who could lead.
*/
export interface TeamsOverview {
  readonly teams: readonly TeamView[];
  readonly free: readonly FreePerson[];
  readonly leads: readonly PersonChoice[];
  /**
  The people whom only another administrator may take into a team the viewer leads.
  */
  readonly closedToOwnTeam: readonly string[];
}
