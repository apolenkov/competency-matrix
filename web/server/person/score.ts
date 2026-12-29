/**
The points of every role and the comparison with the HR grade on the scale of the period.
*/
import { scoreOf } from "../../../src/logic/review/score.ts";
import {
  finalRating,
  hasRoleWeights,
  LEVEL_NAMES,
  TOTAL_WEIGHT,
} from "../../../src/logic/unified-model.ts";
import type { RoleScore } from "../../contract/role-scores.ts";
import type { PeriodCatalog } from "../store/catalog.ts";
const POINTS_PER_PERCENT = 10;

/* Why the calculation names no level, in its own words taken from src/logic/evaluate-role.ts:
   the first wording is the status of an incomplete rating, the second is the level name of a
   zero rating, and a role without weights in the book is not counted at all. */
export const NOT_ALL_RATED = "Не все навыки оценены";
const NO_KNOWLEDGE = "Нет знаний по роли";
const NO_WEIGHTS = "Роль без весов в книге не считается";

/**
A skill of the period with its two sent marks. The lead column already holds the mark that
counts: the administrator's one where they rated, the tech lead's one otherwise.
*/
export interface EffectiveMark {
  readonly id: string;
  readonly self: number | null;
  readonly lead: number | null;
  /**
  The final mark of the skill, as src/logic counts it: the lower of the two answers.
  */
  readonly final: number | null;
}

export function effectiveMarks(
  pairs: readonly {
    readonly id: string;
    readonly self: number | null;
    readonly lead: number | null;
  }[],
): EffectiveMark[] {
  return pairs.map(({ id, self, lead }) => ({
    id,
    self,
    lead,
    final: finalRating({ self, lead }),
  }));
}

function basisOf(catalog: PeriodCatalog, role: number) {
  const { skills, thresholds, levelNames } = catalog;
  return { skills, thresholds, levelNames, role };
}

/**
Whether a skill that carries weight in the role has no final mark: the rating then stays
incomplete, which is the only way a score of the role can miss its level besides zero points.
*/
function hasGap(catalog: PeriodCatalog, role: number, marks: readonly EffectiveMark[]): boolean {
  const answered = new Set(marks.flatMap(({ id, final }) => (final === null ? [] : id)));
  return catalog.skills.some(({ id, weights }) => (weights[role] ?? 0) > 0 && !answered.has(id));
}

/**
Why the role has no level: the words the calculation itself uses in this case.
*/
function levelReasonOf(
  catalog: PeriodCatalog,
  role: number,
  marks: readonly EffectiveMark[],
): string {
  return hasGap(catalog, role, marks) ? NOT_ALL_RATED : NO_KNOWLEDGE;
}

/**
The points out of 1000 and the level of every role of the period. A role in which no skill is
marked yet stays in its place with no points: the calculation has nothing to divide by. Where
the level is absent, the line carries the reason the calculation gives instead of a dash.
*/
export function roleScoresOf(catalog: PeriodCatalog, marks: readonly EffectiveMark[]): RoleScore[] {
  return catalog.roles.map((roleName, role) => {
    if (!hasRoleWeights(catalog.skills, role)) {
      return { roleName, points: 0, level: null, levelReason: NO_WEIGHTS };
    }
    const { points, level } = scoreOf(basisOf(catalog, role), marks);
    return {
      roleName,
      points,
      level,
      levelReason: level === null ? levelReasonOf(catalog, role, marks) : null,
    };
  });
}

export function periodLevel(
  catalog: PeriodCatalog,
  expected: { readonly id: string; readonly name: string } | null,
): string | null {
  if (expected === null) return null;
  const { levelIds, levelNames } = catalog;
  if (levelIds === undefined)
    return indexOfLevel(catalog, expected.name) < 0 ? null : expected.name;
  return levelNames?.[levelIds.indexOf(expected.id)] ?? null;
}

function indexOfLevel(catalog: PeriodCatalog, level: string): number {
  return (catalog.levelNames ?? LEVEL_NAMES).indexOf(level);
}

/**
The level a percentage of the role reaches on the thresholds of the period.
*/
export function levelAt(catalog: PeriodCatalog, percentage: number): string | null {
  const points = percentage * POINTS_PER_PERCENT;
  const index =
    catalog.thresholds.filter((share) => Math.round(share * TOTAL_WEIGHT) <= points).length - 1;
  return (catalog.levelNames ?? LEVEL_NAMES)[index] ?? null;
}

/**
The check of the grade by the skills: the level of the role against the level the grade expects.
*/
export type Verdict = "match" | "above" | "below" | null;

export function verdictOf(
  catalog: PeriodCatalog,
  { level, points }: { readonly level: string | null; readonly points: number | null },
  gradeLevel: string | null,
): Verdict {
  if (gradeLevel === null) return null;
  const grade = indexOfLevel(catalog, gradeLevel);
  // Zero has no level. It cannot match even the first one.
  if (level === null) return points === 0 && grade > 0 ? "below" : null;
  return compareLevels(indexOfLevel(catalog, level), grade);
}

function compareLevels(skill: number, grade: number): Verdict {
  if (skill < 0 || grade < 0) return null;
  if (skill === grade) return "match";
  return skill > grade ? "above" : "below";
}
