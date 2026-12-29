/**
The score of one review. Every number comes from evaluateRole, there is no second formula.
*/
import { evaluateRole, type RoleResult, type SkillShare, skillShares } from "../evaluate-role.ts";
import { type Competency, LEVEL_NAMES, type MatrixData } from "../unified-model.ts";

/**
The status evaluateRole gives when the tech lead has rated every skill; a test keeps the two equal.
*/
const CHECKED_STATUS = "Проверено лидом";

/**
What the calculation takes from the period.
*/
export interface Basis {
  readonly skills: readonly Competency[];
  readonly thresholds: readonly number[];
  /**
  Absent for a period opened before the levels could be renamed.
  */
  readonly levelNames?: readonly string[] | undefined;
  /**
  Index of the role in the weights.
  */
  readonly role: number;
}

/**
A skill with a weight in the role and the two ratings; null is a rating that is absent or hidden.
*/
export interface SkillPair {
  readonly id: string;
  readonly name: string;
  readonly topic: string;
  readonly weight: number;
  readonly self: number | null;
  readonly lead: number | null;
}

export interface ReviewScore {
  readonly points: number;
  readonly level: string | null;
  readonly isPreliminary: boolean;
}

/**
One person in one period, so neither needs a name.
*/
const QUERY = { period: 0, employeeId: "" };

export type Marks = Pick<SkillPair, "id" | "self" | "lead">;

function dataOf(basis: Basis, pairs: readonly Marks[]): MatrixData {
  const { skills, thresholds, levelNames = LEVEL_NAMES } = basis;
  const assessments = pairs.map(({ id, self, lead }) => ({
    ...QUERY,
    skillId: id,
    self,
    lead,
    note: "",
    source: "",
  }));
  const lists = { skills: [...skills], thresholds: [...thresholds], levelNames };
  return { ...lists, employees: [], assessments };
}

export function evaluate(basis: Basis, pairs: readonly Marks[]): RoleResult {
  return evaluateRole(dataOf(basis, pairs), { ...QUERY, role: basis.role });
}

export const HUNDREDTHS_IN_ROLE = 10_000;
/**
A fraction can miss a whole hundredth by a hair.
*/
const TOLERANCE = 1e-6;

/**
One tenth of a point out of 1000 is exactly one hundredth of a percent. For older roles
with a different maximum, never round up across a minimum or a level threshold.
*/
export function shareInHundredths({ points, maximum }: RoleResult): number {
  return Math.floor((points / maximum) * HUNDREDTHS_IN_ROLE + TOLERANCE);
}

/**
What each skill of the role gives to the points of evaluate, over the same marks.
*/
export function sharesOf(basis: Basis, pairs: readonly Marks[]): SkillShare[] {
  return skillShares(dataOf(basis, pairs), { ...QUERY, role: basis.role });
}

/**
Only what a screen may show: the full result also holds the sums of each side.
*/
export function scoreOf(basis: Basis, pairs: readonly Marks[]): ReviewScore {
  const { points, level, status } = evaluate(basis, pairs);
  return {
    points,
    level: (basis.levelNames ?? LEVEL_NAMES).includes(level) ? level : null,
    isPreliminary: status !== CHECKED_STATUS,
  };
}
