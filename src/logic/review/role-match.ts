/**
The roles the answers of a person show: the share of every role, its own minimum, and the order of
the roles. Every share comes from evaluateRole through score.ts, so the roles of a person never
disagree with the table of scores by role. An empty answer is not a zero: each role says how many
of its skills are still without an answer.
*/
import { type Competency, finalRating, hasRoleWeights } from "../unified-model.ts";
import { evaluate, type Marks, shareInHundredths } from "./score.ts";

/**
The share a role asks for when the catalogue of the period names none.
*/
export const DEFAULT_ROLE_MINIMUM = 40;

const HUNDREDTHS_IN_PERCENT = 100;

export interface RoleMatchQuery {
  readonly skills: readonly Competency[];
  readonly thresholds: readonly number[];
  readonly levelNames?: readonly string[] | undefined;
  /**
  The minimum of every role, in percent of its own maximum; a role the list passed over asks
  DEFAULT_ROLE_MINIMUM, which is also all an old catalogue without the field asks.
  */
  readonly minimums?: readonly number[] | undefined;
  readonly marks: readonly Marks[];
}

export interface RoleMatch {
  /**
  Index in the roles of the catalogue.
  */
  readonly role: number;
  /**
  Percent of the maximum to two decimals, never rounded up; zero while no skill is marked.
  */
  readonly percentage: number;
  readonly minimum: number;
  readonly meetsMinimum: boolean;
  /**
  Skills carrying weight in the role without any answer: the share above counts them as unknown,
  and the questionnaire still has to ask them.
  */
  readonly unanswered: number;
}

export interface RoleMatches {
  /**
  Every role of the catalogue, in the order of the catalogue.
  */
  readonly byRole: readonly RoleMatch[];
  /**
  The role indices, the strongest match first; alike roles keep the order of the catalogue.
  */
  readonly order: readonly number[];
}

function answeredIds(marks: readonly Marks[]): ReadonlySet<string> {
  return new Set(
    marks.flatMap(({ id, self, lead }) => (finalRating({ self, lead }) === null ? [] : id)),
  );
}

function matchOf(query: RoleMatchQuery, answered: ReadonlySet<string>, role: number): RoleMatch {
  const { skills, thresholds, levelNames, minimums, marks } = query;
  const minimum = minimums?.[role] ?? DEFAULT_ROLE_MINIMUM;
  const unanswered = skills.filter(
    ({ id, weights }) => (weights[role] ?? 0) > 0 && !answered.has(id),
  ).length;
  // A role without a single weight, as a book written before the role shows it, divides by nothing:
  // it stands at zero and asks for nothing, and only a minimum of zero would let it pass.
  const percentage = hasRoleWeights(skills, role)
    ? shareInHundredths(evaluate({ skills, thresholds, levelNames, role }, marks)) /
      HUNDREDTHS_IN_PERCENT
    : 0;
  return { role, percentage, minimum, meetsMinimum: percentage >= minimum, unanswered };
}

/**
The match of every role of the catalogue and the order of the roles by it. The roles are those the
weights of the skills describe: an old catalogue holds fewer of them, a new one more, and each of them
is counted by the very calculation of src/logic.
*/
export function matchRoles(query: RoleMatchQuery): RoleMatches {
  const answered = answeredIds(query.marks);
  const roles = Math.max(0, ...query.skills.map(({ weights }) => weights.length));
  const byRole = Array.from({ length: roles }, (_unused, role) => matchOf(query, answered, role));
  const order = byRole
    .toSorted((first, second) => second.percentage - first.percentage)
    .map(({ role }) => role);
  return { byRole, order };
}
