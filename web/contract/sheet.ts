/**
What the two rating screens receive from the server. Nothing hidden is described here because nothing hidden is sent.
*/

const HIGHEST = 3;
export type Rating = 0 | 1 | 2 | typeof HIGHEST;
export const RATINGS: readonly Rating[] = [0, 1, 2, HIGHEST];

interface SheetSkill {
  readonly isOptional?: boolean;
  readonly isPrimary?: boolean;
  readonly id: string;
  /**
  The full name of the catalogue: the topic comes first, "Library · Loans".
  */
  readonly name: string;
  /**
  The topic on the left of the screen.
  */
  readonly topic: string;
  /**
  What the skill means, plain text: its own words or those of the topic; empty when there are none.
  */
  readonly about: string;
  readonly value: Rating | null;
  readonly note: string;
  /**
  Sent ratings are read-only.
  */
  readonly sent: boolean;
}

export interface TopicAbout {
  readonly topic: string;
  readonly about: string;
}

interface Sheet {
  readonly reviewId: string;
  readonly personName: string;
  /**
  What each topic of the sheet means; empty when there are no words.
  */
  readonly topicAbout: readonly TopicAbout[];
  /**
  The sending can still be taken back. It says nothing about the other side.
  */
  readonly canRecall: boolean;
  /**
  What the viewer has sent of this side, the newest first, a sending taken back included.
  */
  readonly sends: readonly PastSending[];
}

export interface PastSending {
  /**
  A day, a month and the time in words.
  */
  readonly at: string;
  readonly skills: number;
}

export interface SelfSheet extends Sheet {
  readonly skills: readonly SheetSkill[];
  /**
  An issued result of an earlier period exists and this sheet is not sent.
  */
  readonly canTakePrevious: boolean;
  /**
  That earlier period in words, to say where the answers come from; null when there is none.
  */
  readonly previousTitle: string | null;
}

export interface LeadSkill extends SheetSkill {
  // The server confirmed a cleared override. The displayed number is the lead's sent mark.
  readonly clearedToLead?: true;
  readonly cannotRate: boolean;
  /**
  One of the heaviest skills that make up 70 % of the weight.
  */
  readonly main: boolean;
}

export interface SentLink {
  readonly title: string;
  readonly href: string;
  /**
  The next sheet to rate: the main step after a sending.
  */
  readonly isNext?: true;
}

export interface LeadSheet extends Sheet {
  readonly afterSend?: readonly SentLink[];
  /**
  The share of the points of the role held by the main skills, in whole percent, rounded down.
  */
  readonly mainShare: number;
  /**
  Skills the administrator asks to correct, with their words.
  */
  readonly toCorrect: readonly { readonly skillId: string; readonly reason: string }[];
  readonly skills: readonly LeadSkill[];
  /**
  Only on the administrator's sheet, where no row is locked: what still waits for sending.
  */
  readonly administrator?: AdminAnswers;
  /**
  The assigned reviewer whose place the administrator takes; null when nobody is assigned, and absent
  where the viewer checks the person themselves.
  */
  readonly inPlaceOf?: string | null;
}

export interface AdminAnswers {
  /**
  Skills with a saved answer of the administrator that is not sent.
  */
  readonly unsent: readonly string[];
  /**
  When the administrator sent last; null while nothing is sent or something of theirs waits.
  */
  readonly sentAt: string | null;
  /**
  The same moment while something waits too: an undone change brings back this sending, not a newer one.
  */
  readonly lastSentAt: string | null;
}

/**
What has changed in one skill, and nothing else: an old value from another window must not come back.
*/
export interface RatingChange {
  readonly skillId: string;
  readonly value?: Rating | null;
  readonly note?: string;
  readonly cannotRate?: boolean;
}

export type SaveState = "saved" | "saving" | "failed" | "signedOut" | "refused";

/**
Names the person the page was opened for: another sign-in in the browser must not receive their changes.
*/
export const PERSON_HEADER = "x-matrix-person";

export interface SheetActions {
  readonly saveState: SaveState;
  readonly onChange: (change: RatingChange) => void;
  /**
  Reviewers send completed ratings. Self ratings are saved automatically.
  */
  readonly onSend: (skillIds: readonly string[], blanks?: "zero") => void;
  readonly onRecall: () => void;
}
