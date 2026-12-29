/**
Why a role has its percent: what every topic and every skill gave and what it could have given.
The addends are those of evaluateRole; here they are only rounded so that they still add up.
*/
import { required } from "../required.ts";
import { hasRoleWeights } from "../unified-model.ts";
import {
  type Basis,
  evaluate,
  HUNDREDTHS_IN_ROLE,
  type Marks,
  shareInHundredths,
  sharesOf,
} from "./score.ts";

/**
Whole hundredths of a percent of the role.
*/
interface Part {
  readonly gained: number;
  readonly possible: number;
}

export interface SkillReason extends Part {
  readonly id: string;
  readonly name: string;
  /**
  The mark that counts, the lower of the two; null while nobody has answered.
  */
  readonly mark: number | null;
}

export interface TopicReason extends Part {
  readonly topic: string;
  readonly skills: readonly SkillReason[];
}

interface Exact extends SkillReason {
  readonly topic: string;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/**
Whole numbers that add up to the total: each part is cut down, and the points left over go to the
parts that lost the most.
*/
function whole(parts: readonly number[], total: number): number[] {
  const cut = parts.map((part) => Math.floor(part));
  const lost = parts.map((part, index) => part - required(cut[index]));
  const left = Math.max(0, total - sum(cut));
  const order = lost
    .map((loss, index) => ({ loss, index }))
    .toSorted((a, b) => b.loss - a.loss)
    .slice(0, left);
  const raised = new Set(order.map(({ index }) => index));
  return cut.map((part, index) => (raised.has(index) ? part + 1 : part));
}

function rounded<T extends Part>(rows: readonly T[], total: Part): T[] {
  const gained = whole(
    rows.map((row) => row.gained),
    total.gained,
  );
  const possible = whole(
    rows.map((row) => row.possible),
    total.possible,
  );
  return rows.map((row, index) => ({
    ...row,
    gained: required(gained[index]),
    possible: required(possible[index]),
  }));
}

function totalOf(rows: readonly Part[]): Part {
  return {
    gained: sum(rows.map(({ gained }) => gained)),
    possible: sum(rows.map(({ possible }) => possible)),
  };
}

function exactOf(basis: Basis, marks: readonly Marks[], maximum: number): Exact[] {
  const scale = HUNDREDTHS_IN_ROLE / maximum;
  const skills = new Map(basis.skills.map((skill) => [skill.id, skill]));
  return sharesOf(basis, marks).map(({ skillId, weight, rating, points }) => {
    const { name, block } = required(skills.get(skillId), skillId);
    const share = { gained: points * scale, possible: weight * scale };
    return { id: skillId, name, topic: block, mark: rating, ...share };
  });
}

function heaviestFirst<T extends Part>(rows: readonly T[]): T[] {
  return rows.toSorted((a, b) => b.possible - a.possible);
}

function withoutTopic({ id, name, mark, gained, possible }: Exact): SkillReason {
  return { id, name, mark, gained, possible };
}

/**
The topics of the role, the heaviest first, and their skills in the same order. What the topics
gave adds up to the very percent of the role, and the skills add up to their topic.
A role without weights has nothing to explain.
*/
export function roleReasons(basis: Basis, marks: readonly Marks[]): TopicReason[] {
  if (!hasRoleWeights(basis.skills, basis.role)) return [];
  const result = evaluate(basis, marks);
  const skills = exactOf(basis, marks, result.maximum);
  const exact = [...Map.groupBy(skills, ({ topic }) => topic)].map(([topic, rows]) => ({
    topic,
    rows,
    ...totalOf(rows),
  }));
  const topics = rounded(exact, {
    gained: shareInHundredths(result),
    possible: HUNDREDTHS_IN_ROLE,
  });
  return heaviestFirst(topics).map(({ topic, rows, gained, possible }) => ({
    topic,
    gained,
    possible,
    skills: heaviestFirst(rounded(rows, { gained, possible })).map((row) => withoutTopic(row)),
  }));
}
