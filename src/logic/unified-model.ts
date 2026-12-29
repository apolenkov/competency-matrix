export const LEVEL_NAMES = ["Junior", "Middle", "Senior", "Senior+"];
export const MAX_RATING = 3;
export const TOTAL_WEIGHT = 1000;

export interface Competency {
  id: string;
  block: string;
  name: string;
  sourceBlock: string;
  sourceName: string;
  weights: number[];
}

export function skillOrigin(skill: Competency): string {
  return skill.sourceBlock && skill.sourceName ? "Из исходной анкеты" : "Новый навык";
}

export interface Employee {
  id: string;
  name: string;
  role: string;
  currentLevel: string;
}

export interface Assessment {
  period: number;
  employeeId: string;
  skillId: string;
  self: number | null;
  lead: number | null;
  note: string;
  source: string;
}

export interface MatrixData {
  skills: Competency[];
  employees: Employee[];
  assessments: Assessment[];
  thresholds: number[];
  /**
  The names of the levels of a period, lowest first; LEVEL_NAMES when absent.
  */
  levelNames?: readonly string[];
  /**
  Whether the book held a column for each role. A role added after the book was written has none,
  and only such a role may keep the sum of its weights at 0. Absent means every role has a column.
  */
  roleColumns?: readonly boolean[];
}

/**
Whether a role has any weight in these skills: a book written before the role appeared holds none,
and such a role is not counted and not compared.
*/
export function hasRoleWeights(skills: readonly Competency[], role: number): boolean {
  return skills.some((skill) => (skill.weights[role] ?? 0) > 0);
}

export function assessmentKey(row: Pick<Assessment, "period" | "employeeId" | "skillId">): string {
  return JSON.stringify([row.period, row.employeeId, row.skillId]);
}

export function finalRating({ self, lead }: Pick<Assessment, "self" | "lead">): number | null {
  if (self === null) return lead;
  return lead === null ? self : Math.min(self, lead);
}
