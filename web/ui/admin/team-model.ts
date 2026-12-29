/**
Pure helpers of the teams screen: members, free people and the lists of choices.
*/
import type { PersonState } from "../../contract/person.ts";
import { nameProblemOf } from "../name-problem.ts";
import type { PickerItem } from "../picker/model.ts";
import { type Ask, RESTORE_NOTE } from "../shell/ask.ts";
import {
  ofPersonWord,
  personWord,
  type ReviewerRow,
  teamOfReviewer,
  type TeamRow,
} from "./model.ts";

const NO_LOAD = "никого не проверяет";

const STATE_WORDS: Readonly<Record<PersonState, string>> = {
  none: "не начато",
  sent: "отправлено",
  rated: "оценено",
  hidden: "оценка скрыта",
};

/**
The state of the rating in words: it speaks of the rating, so it is one form for everyone.
The screens still pass the gender of the person, which the words no longer need.
*/
export const stateWord: (state: PersonState, isFemale: boolean) => string = (state) =>
  STATE_WORDS[state];

const TEAM_NAME_WORDS = {
  emptyName: "Введите название команды",
  alreadyTaken: "Такая команда уже есть",
} as const;

/**
The name check of the form with the two phrases of the prototype; empty when the name is fine.
*/
export function nameProblem(name: string, taken: readonly string[]): string {
  return nameProblemOf({ name, taken, ...TEAM_NAME_WORDS });
}

/**
The question about a delete of the team: what becomes of its people and their ratings.
*/
export function deleteAsk(name: string, people: number): Ask {
  const verb = people === 1 ? "останется" : "останутся";
  const who = `${String(people)} ${personWord(people)} ${verb} без команды`;
  return {
    question: `Удалить команду «${name}»?`,
    note: `${who}, их оценки сохранятся. ${RESTORE_NOTE}`,
  };
}

/**
The words of a choice the viewer may not make: they lead the team, and another administrator moves people to them.
*/
export function closedWord(name: string): string {
  return `${name} (вы лид этой команды)`;
}

export function memberIdsOf(team: TeamRow): readonly string[] {
  const lead = team.leadId;
  return lead === null || team.memberIds.includes(lead)
    ? team.memberIds
    : [lead, ...team.memberIds];
}

export function freeReviewers(
  reviewers: readonly ReviewerRow[],
  teams: readonly TeamRow[],
): readonly ReviewerRow[] {
  return reviewers.filter((person) => teamOfReviewer(teams, person.personId) === undefined);
}

function loadNote(load: number): string {
  return load === 0 ? NO_LOAD : `проверяет ${String(load)} ${ofPersonWord(load)}`;
}

/**
The people a check can go to: the lead stands out, and the rated person himself never
stands in the list — the server would only refuse him.
*/
export function reviewerItems(
  reviewers: readonly ReviewerRow[],
  leadId: string | null,
  ratedId: string | null = null,
): PickerItem[] {
  return reviewers
    .filter((person) => person.personId !== ratedId)
    .map((person) => ({
      value: person.personId,
      label: person.name,
      note: person.personId === leadId ? "лид команды" : loadNote(person.load),
    }));
}

export function reviewerTag(team: TeamRow | undefined, reviewerId: string): string {
  return team?.leadId === reviewerId ? "лид команды" : "проверяет не лид команды";
}

export function nameOfPerson(
  personId: string,
  people: readonly { readonly personId: string; readonly name: string }[],
  reviewers: readonly ReviewerRow[],
): string {
  const known = people.find((row) => row.personId === personId);
  return known === undefined
    ? (reviewers.find((person) => person.personId === personId)?.name ?? "")
    : known.name;
}

export function roleOfPerson(
  personId: string,
  people: readonly { readonly personId: string; readonly roleName: string }[],
  reviewers: readonly ReviewerRow[],
): string {
  const known = people.find((row) => row.personId === personId);
  if (known !== undefined) return known.roleName;
  return reviewers.find((person) => person.personId === personId)?.isAdmin === true
    ? "Администратор"
    : "";
}
