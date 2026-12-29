import { required } from "./required.ts";
import {
  type Assessment,
  finalRating,
  LEVEL_NAMES,
  type MatrixData,
  MAX_RATING,
} from "./unified-model.ts";

const ROUNDING_SCALE = 10;

export interface RoleQuery {
  period: number;
  employeeId: string;
  role: number;
}

interface ReviewSummary {
  pendingReviewCount: number;
  pendingReviewPoints: number;
  leadDifference: number | null;
}

export interface RoleResult extends ReviewSummary {
  points: number;
  selfPoints: number;
  leadPoints: number;
  maximum: number;
  percentage: number;
  coverage: number;
  leadCoverage: number;
  level: string;
  status: string;
}

interface Weighted {
  row: Assessment;
  weight: number;
}

// A rated skill: its role weight and the rating that one of the totals counts.
interface Counted {
  weight: number;
  rating: number;
}

function counted(rows: readonly Weighted[], pick: (row: Assessment) => number | null): Counted[] {
  return rows.flatMap(({ row, weight }) => {
    const rating = pick(row);
    return rating === null ? [] : { weight, rating };
  });
}

function pointsIn({ weight, rating }: Counted): number {
  return (weight * rating) / MAX_RATING;
}

function pointsOf(items: readonly Counted[]): number {
  return items.reduce((total, item) => total + pointsIn(item), 0);
}

function weightOf(items: readonly { weight: number }[]): number {
  return items.reduce((total, { weight }) => total + weight, 0);
}

// Rounds half away from zero to one decimal and never returns a negative zero.
function round(value: number): number {
  const scaled = (Math.abs(value) + Number.EPSILON) * ROUNDING_SCALE;
  const rounded = Math.round(scaled) / ROUNDING_SCALE;
  return rounded === 0 ? 0 : Math.sign(value) * rounded;
}

function awaitsReview({ self, lead }: Assessment): number | null {
  return lead === null ? self : null;
}

function ratingGap({ self, lead }: Assessment): number | null {
  return self === null || lead === null ? null : lead - self;
}

function levelOf(data: MatrixData, coverage: number, percentage: number): string {
  if (coverage < 1) return "Неполная оценка";
  if (percentage === 0) return "Нет знаний по роли";
  const passed = data.thresholds.filter((threshold) => percentage >= threshold).length;
  return required((data.levelNames ?? LEVEL_NAMES)[passed - 1], "уровень");
}

function statusOf(coverage: number, isFullyCompared: boolean): string {
  if (coverage < 1) return "Не все навыки оценены";
  return isFullyCompared ? "Проверено лидом" : "Предварительно";
}

function weightedRows(data: MatrixData, { period, employeeId, role }: RoleQuery): Weighted[] {
  const weights = new Map(data.skills.map((skill) => [skill.id, required(skill.weights[role])]));
  return data.assessments
    .filter((row) => row.period === period && row.employeeId === employeeId)
    .map((row) => ({
      row,
      weight: required(weights.get(row.skillId), row.skillId),
    }));
}

function reviewSummary(rows: readonly Weighted[]): ReviewSummary & { comparableWeight: number } {
  const pending = counted(rows, awaitsReview).filter(({ weight }) => weight > 0);
  const comparable = counted(rows, ratingGap);
  const comparableWeight = weightOf(comparable);
  return {
    pendingReviewCount: pending.length,
    pendingReviewPoints: round(pointsOf(pending)),
    comparableWeight,
    leadDifference: comparableWeight > 0 ? round(pointsOf(comparable)) : null,
  };
}

/**
The roles are those of the data: an administrator adds roles that the constant does not hold.
*/
function maximumOf({ skills }: MatrixData, role: number): number {
  if (skills.some(({ weights }) => weights[role] === undefined)) {
    throw new Error(`Неизвестная роль: ${role}`);
  }
  const maximum = skills.reduce((total, { weights }) => total + required(weights[role]), 0);
  // A book written before the role appeared leaves it without weights: dividing by its maximum would
  // invent levels out of nothing, so the role is simply not counted.
  if (maximum === 0) {
    throw new Error(`Роль без весов в книге не считается: ${role}`);
  }
  return maximum;
}

/**
What one skill puts into the points of the role: the very addend evaluateRole sums, not rounded.
*/
export interface SkillShare {
  readonly skillId: string;
  readonly weight: number;
  /**
  The rating that counts; null while nobody has answered.
  */
  readonly rating: number | null;
  readonly points: number;
}

/**
Every skill with a weight in the role, answered or not, in the order of the catalogue.
*/
export function skillShares(data: MatrixData, query: RoleQuery): SkillShare[] {
  const ratings = new Map(
    weightedRows(data, query).map(({ row }) => [row.skillId, finalRating(row)]),
  );
  return data.skills.flatMap(({ id: skillId, weights }) => {
    const weight = required(weights[query.role], skillId);
    const rating = ratings.get(skillId) ?? null;
    return weight > 0
      ? { skillId, weight, rating, points: pointsIn({ weight, rating: rating ?? 0 }) }
      : [];
  });
}

export function evaluateRole(data: MatrixData, query: RoleQuery): RoleResult {
  const maximum = maximumOf(data, query.role);
  const rows = weightedRows(data, query);
  const finals = counted(rows, finalRating);
  const leads = counted(rows, (row) => row.lead);
  const { comparableWeight, ...review } = reviewSummary(rows);
  const points = round(pointsOf(finals));
  const coverage = weightOf(finals) / maximum;
  const percentage = points / maximum;
  return {
    points,
    selfPoints: round(pointsOf(counted(rows, (row) => row.self))),
    leadPoints: round(pointsOf(leads)),
    ...review,
    maximum,
    percentage,
    coverage,
    leadCoverage: weightOf(leads) / maximum,
    level: levelOf(data, coverage, percentage),
    status: statusOf(coverage, comparableWeight >= maximum),
  };
}
