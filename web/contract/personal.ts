/**
The skills people keep for themselves next to the sheet, and what an administrator makes of them.
*/
import type { Rating } from "./sheet.ts";

interface SkillWords {
  readonly name: string;
  /**
  Empty when the person has explained nothing.
  */
  readonly about: string;
}

/**
What a person types; without a mark the skill is named and not rated yet.
*/
export interface PersonalDraft extends SkillWords {
  readonly value: Rating | null;
}

export interface PersonalSkill extends PersonalDraft {
  readonly id: string;
}

/**
Every action of both screens ends when the fresh rows are on the screen, and rejects with the words of the
refusal, so the form can stay open and say them.
*/
export interface OwnSkillActions {
  readonly add: (draft: PersonalDraft) => Promise<void>;
  readonly edit: (id: string, draft: PersonalDraft) => Promise<void>;
  readonly remove: (id: string) => Promise<void>;
  readonly restore: (id: string) => Promise<void>;
}

/**
What the administrator has read before the decision: other words by then refuse it.
*/
export interface ShownSkill extends SkillWords {
  readonly id: string;
}

/**
A skill nobody has decided about. The mark of its author is not here: the administrator does not see it.
*/
export interface Suggestion extends ShownSkill {
  readonly author: string;
  /**
  How many other people have a skill of the same name.
  */
  readonly similar: number;
}

/**
A topic or a role to choose from.
*/
export interface NamedOption {
  readonly id: string;
  readonly name: string;
}

export interface SuggestionQueue {
  readonly suggestions: readonly Suggestion[];
  readonly topics: readonly NamedOption[];
  readonly roles: readonly NamedOption[];
}

/**
The place a skill gets in the catalogue: its topic, the roles that ask for it and the mark they need.
*/
export interface Promotion {
  readonly topicId: string;
  readonly roleIds: readonly string[];
  readonly need: Rating;
}

export interface DecisionActions {
  readonly promote: (shown: ShownSkill, place: Promotion) => Promise<void>;
  readonly keepPersonal: (shown: ShownSkill) => Promise<void>;
}
