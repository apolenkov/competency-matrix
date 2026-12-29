/**
What to raise to reach the next level, and what the employee gains by agreeing with the tech lead.
*/
import { required } from "../required.ts";
import { finalRating, LEVEL_NAMES, MAX_RATING } from "../unified-model.ts";
import { type Basis, evaluate, type SkillPair } from "./score.ts";
type Score = ReturnType<typeof evaluate>;

/**
A longer list is a plan for years, not for the next period.
*/
const MOST_STEPS = 12;
const TENTHS = 10;

/**
The differences of two scores with one decimal place keep one decimal place.
*/
function tenth(points: number): number {
  return Math.round(points * TENTHS) / TENTHS;
}

/**
Raising the skill by one step brings this many points.
*/
interface GrowthStep {
  readonly skillId: string;
  readonly name: string;
  readonly topic: string;
  readonly from: number;
  readonly to: number;
  readonly points: number;
}

export interface Growth {
  /**
  Null at the highest level.
  */
  readonly nextLevel: string | null;
  readonly missing: number;
  readonly steps: readonly GrowthStep[];
  /**
  The score after all the steps.
  */
  readonly reached: number;
}

function counted(pair: SkillPair): number {
  return finalRating(pair) ?? 0;
}

export function isLeadAbove({ self, lead }: SkillPair): boolean {
  return self !== null && lead !== null && lead > self;
}

/**
Heaviest first, the weaker of two equal ones first. Where the tech lead rated higher, the employee needs
a corrected self-rating and not growth, so such a skill is left out.
*/
function toRaise(pairs: readonly SkillPair[]): SkillPair[] {
  return pairs
    .filter((pair) => counted(pair) < MAX_RATING && !isLeadAbove(pair))
    .toSorted((a, b) => b.weight - a.weight || counted(a) - counted(b));
}

function stepOf(basis: Basis, pair: SkillPair): GrowthStep {
  const { id, name, topic } = pair;
  const from = counted(pair);
  const to = Math.min(MAX_RATING, from + 1);
  // The points of the step alone: a difference of two rounded totals would be a tenth off at times.
  const { points } = evaluate(basis, [{ id, self: to - from, lead: to - from }]);
  return { skillId: id, name, topic, from, to, points };
}

function raised(pair: SkillPair, to: number): SkillPair {
  const { self, lead } = pair;
  return {
    ...pair,
    self: Math.max(self ?? 0, to),
    lead: lead === null ? null : Math.max(lead, to),
  };
}

/**
The next level of the scale is reached; the lowest one takes any points at all.
*/
function isReached(percentage: number, goal: number): boolean {
  return percentage > 0 && percentage >= goal;
}

/**
Points still needed; the lowest level is reached by the first points at all.
*/
function missingTo(
  goal: number,
  { points, maximum }: Score,
  [first]: readonly GrowthStep[],
): number {
  return tenth(goal === 0 ? (first?.points ?? 0) : goal * maximum - points);
}

export function growthOf(basis: Basis, pairs: readonly SkillPair[]): Growth {
  const start = evaluate(basis, pairs);
  const { points, percentage } = start;
  let current = start;
  // With no points at all there is no level yet, so even the threshold of zero is ahead.
  const next =
    percentage === 0 ? 0 : basis.thresholds.findIndex((threshold) => threshold > percentage);
  if (next === -1) return { nextLevel: null, missing: 0, steps: [], reached: points };
  const goal = required(basis.thresholds[next]);
  let rows = [...pairs];
  const steps: GrowthStep[] = [];
  for (const pair of toRaise(pairs).slice(0, MOST_STEPS)) {
    if (isReached(current.percentage, goal)) break;
    const step = stepOf(basis, pair);
    rows = rows.map((row) => (row.id === pair.id ? raised(row, step.to) : row));
    current = evaluate(basis, rows);
    steps.push(step);
  }
  return {
    nextLevel: required((basis.levelNames ?? LEVEL_NAMES)[next], "уровень"),
    missing: missingTo(goal, start, steps),
    steps,
    reached: current.points,
  };
}

/**
Points the skills would add if the employee agreed with the higher rating of the tech lead.
*/
export function leadAboveGain(
  basis: Basis,
  pairs: readonly SkillPair[],
): { readonly count: number; readonly points: number } {
  const agreed = pairs.map((pair) => (isLeadAbove(pair) ? { ...pair, self: pair.lead } : pair));
  return {
    count: pairs.filter((pair) => isLeadAbove(pair)).length,
    points: tenth(evaluate(basis, agreed).points - evaluate(basis, pairs).points),
  };
}
