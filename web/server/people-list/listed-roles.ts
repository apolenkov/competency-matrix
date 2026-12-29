import { required } from "../../../src/logic/required.ts";
import { growthOf } from "../../../src/logic/review/growth.ts";
import { weightIn } from "../../../src/logic/review/main-skills.ts";
import { matchRoles } from "../../../src/logic/review/role-match.ts";
import { isSelfSent } from "../../../src/logic/review/stage.ts";
import { hasRoleWeights } from "../../../src/logic/unified-model.ts";
import type { ListedRole, RatingSides } from "../../contract/people.ts";
import type { RoleScore } from "../../contract/role-scores.ts";
import {
  type EffectiveMark,
  effectiveMarks,
  levelAt,
  NOT_ALL_RATED,
  roleScoresOf,
} from "../person/score.ts";
import { isRoleCovered } from "../review/coverage.ts";
import { pairsOf, type WeighedPair, withAdminMarks } from "../review/pairs.ts";
import { pendingAssessment } from "../review/shown-state.ts";
import { type PeriodCatalog, roleRenames } from "../store/catalog.ts";
import type { SentValue } from "../store/ratings.ts";
import { countedAdmin, type OpenedReview } from "../store/reviews.ts";

export interface ReadyReview extends OpenedReview {
  readonly numeric: ReadonlySet<string>;
  readonly isAssessed: boolean;
}
type Sent = readonly SentValue[];
function rankOf({ level, reason, catalogIndex }: ListedRole, own: number): number {
  if (catalogIndex === own) return -1;
  if (level === null) return 2;
  return reason === null ? 0 : 1;
}

const ABSENT = "нет в каталоге этой оценки";

/**
The column of a role in the catalogue of the period, or -1. A role renamed while the period is
open keeps the column it had under its old name.
*/
function columnOf({ catalog, row }: OpenedReview, name: string): number {
  const renamed = roleRenames.parse(row.period.roleRenames).find((entry) => entry.current === name);
  return catalog.roles.indexOf(renamed?.original ?? name);
}
function isScored({ skills }: PeriodCatalog, column: number): boolean {
  return column !== -1 && hasRoleWeights(skills, column);
}
function withoutScore(name: string, column: number, reason: string): ListedRole {
  return {
    name,
    catalogIndex: column < 0 ? null : column,
    points: null,
    level: null,
    reason,
    nextLevel: null,
    missing: null,
    skills: [],
  };
}

// A role named before any answer that counts has arrived.
function unanswered(review: OpenedReview, name: string): ListedRole {
  const column = columnOf(review, name);
  return withoutScore(
    name,
    column,
    isScored(review.catalog, column) ? pendingAssessment(review) : ABSENT,
  );
}

export function waitingRoles(review: OpenedReview, manual: string | null): ListedRole[] {
  const own = unanswered(review, review.row.role);
  if (manual === null) return [own];
  const other = unanswered(review, manual);
  return other.catalogIndex === review.role ? [other] : [own, other];
}

interface Described {
  readonly score: RoleScore;
  readonly role: number;
  readonly name: string;
  readonly percentage: number;
}

/**
A role with answers missing. The answers there are already name a level: it can only grow when the
rest is rated. Nobody is awaited once the lead has finished or the result is issued.
*/
function withGaps(review: ReadyReview, { score, role, name, percentage }: Described): ListedRole {
  const reason = role === review.role ? "предварительно" : NOT_ALL_RATED;
  const bare = withoutScore(name, role, reason);
  return percentage === 0
    ? bare
    : { ...bare, level: levelAt(review.catalog, percentage), points: score.points };
}

function describe(
  { review, pairs }: { readonly review: ReadyReview; readonly pairs: readonly WeighedPair[] },
  { score, role, name, percentage }: Described,
): ListedRole {
  const { catalog, numeric } = review;
  const { level, points, levelReason: reason } = score;
  const isGapped = level === null && percentage > 0;
  if (isGapped || !isRoleCovered(numeric, catalog.skills, role)) {
    return withGaps(review, { score, role, name, percentage });
  }
  const base = { name, catalogIndex: role, level, points, reason };
  if (level === null) return { ...base, nextLevel: null, missing: null, skills: [] };
  const rows = catalog.skills
    .map((skill, index) => ({ ...required(pairs[index]), weight: weightIn(skill, role) }))
    .filter((pair) => pair.weight > 0);
  const { nextLevel, missing, steps } = growthOf({ ...catalog, role }, rows);
  return { ...base, nextLevel, missing, skills: steps.map((step) => step.name) };
}

// Same sent pairs and administrator replacements as the table of scores.
function counted(review: OpenedReview, rows: Sent): WeighedPair[] {
  const sent = rows.map((row) => ({ ...row, note: "" }));
  const sides = sent.flatMap((row) => (row.side === "ADMIN" ? [] : { ...row, side: row.side }));
  return withAdminMarks(
    pairsOf(review, sides, review.catalog.skills),
    countedAdmin(
      review.row,
      sent.filter((row) => row.side === "ADMIN"),
    ),
  );
}

function matchedIndices(
  review: ReadyReview,
  result: ReturnType<typeof matchRoles>,
  assigned: number,
): number[] {
  const { catalog } = review;
  const matches = result.order.filter(
    (index) =>
      hasRoleWeights(catalog.skills, index) &&
      (result.byRole[index]?.meetsMinimum === true || index === assigned),
  );
  // A manual choice for the next period must not displace this period's assessed role.
  return matches.includes(review.role) ? matches : [review.role, ...matches];
}
const NO_SIDES = { ownPoints: null, leadPoints: null } as const;

/**
The role of the review counted twice, by each side alone.
*/
export function sidesOf(review: ReadyReview, rows: Sent): RatingSides {
  const isOwnSent = isSelfSent(review.facts);
  const isWithoutLead = review.facts.isWithoutLead === true;
  if (rows.length === 0) return { ...NO_SIDES, isOwnSent, isAlone: isWithoutLead };
  const marks = effectiveMarks(counted(review, rows));
  const pointsBy = (sideOf: (mark: EffectiveMark) => number | null): number | null => {
    const alone = marks.map((mark) => {
      const value = sideOf(mark);
      return { id: mark.id, self: value, lead: value, final: value };
    });
    return alone.every(({ final }) => final === null)
      ? null
      : (roleScoresOf(review.catalog, alone)[review.role]?.points ?? null);
  };
  const leadPoints = pointsBy(({ lead }) => lead);
  return {
    ownPoints: pointsBy(({ self }) => self),
    leadPoints,
    isOwnSent,
    isAlone: isWithoutLead && leadPoints === null,
  };
}

export function listedRoles(review: ReadyReview, rows: Sent, manual: string | null): ListedRole[] {
  const { catalog } = review;
  const pairs = counted(review, rows);
  const marks = effectiveMarks(pairs);
  const result = matchRoles({ ...catalog, minimums: catalog.roleMinimums, marks });
  const scores = roleScoresOf(catalog, marks);
  const assigned = manual === null ? -1 : columnOf(review, manual);
  const roles = matchedIndices(review, result, assigned)
    .map((role) => {
      const score = required(scores[role]);
      // The column of the role named by hand speaks under the name it has now.
      const name = manual !== null && role === assigned ? manual : score.roleName;
      return describe(
        { review, pairs },
        { score, role, name, percentage: result.byRole[role]?.percentage ?? 0 },
      );
    })
    // The review role comes first. Other roles keep their order within each group.
    .toSorted((a, b) => rankOf(a, review.role) - rankOf(b, review.role));
  if (manual !== null && !isScored(catalog, assigned)) {
    roles.push(withoutScore(manual, assigned, ABSENT));
  }
  return roles;
}
