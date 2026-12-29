import { z } from "zod";

import {
  type Assessment,
  type Competency,
  type Employee,
  type MatrixData,
  MAX_RATING,
} from "../logic/unified-model.ts";
import { catalogIndex, readData, ROLES } from "./catalog-files.ts";
export { readData } from "./catalog-files.ts";
import { inlineTopics } from "./inline-hints.ts";

const PERIOD = 202_609;
const text = z.string().min(1);
const weights = z.array(z.number().nonnegative()).length(ROLES.length);
const skillFile = z
  .array(
    z.object({
      id: text,
      name: text,
      block: text,
      sourceBlock: z.string(),
      sourceName: z.string(),
      weights,
    }),
  )
  .min(1);

interface Catalog {
  thresholds: number[];
  skills: Competency[];
}

// The order of topics as the hint file writes them: the development stages lead, the technical
// topics keep the order of the data. Sorting by block name would scatter the stages over the list.
function topicOrder(): ReadonlyMap<string, number> {
  return new Map(Object.keys(inlineTopics).map((name, position) => [name, position]));
}

export function loadCatalog(): Catalog {
  const index = catalogIndex;
  const topics = topicOrder();
  const unknown = topics.size;
  const rankOf = (block: string): number => topics.get(block) ?? unknown;
  const skills = index.skills
    .flatMap((path) => skillFile.parse(readData(path)))
    .toSorted((a, b) => rankOf(a.block) - rankOf(b.block) || a.block.localeCompare(b.block, "ru"));
  return { thresholds: index.thresholds, skills };
}

const DEMO_LEVELS = ["Junior", "Senior", "Junior", "Senior+", "Middle"];
// A demo rating cycles through every mark of the scale, zero included.
const DEMO_MARKS = MAX_RATING + 1;

function demoEmployee(currentLevel: string, index: number): Employee {
  return {
    id: `demo-${index + 1}`,
    name: `Сотрудник ${index + 1}`,
    role: ROLES[0] ?? "",
    currentLevel,
  };
}

interface DemoSlot {
  employeeId: string;
  person: number;
  index: number;
}

function demoAssessment(skill: Competency, { employeeId, person, index }: DemoSlot): Assessment {
  const isRated = (skill.weights[0] ?? 0) > 0;
  return {
    period: PERIOD,
    employeeId,
    skillId: skill.id,
    self: isRated ? (index + person) % DEMO_MARKS : null,
    lead: isRated && person % 2 === 0 ? (index + person * 2) % DEMO_MARKS : null,
    note: "",
    source: isRated ? "Пример" : "",
  };
}

// A sample with invented employees: the repository keeps no real ratings.
export function demoMatrix(): MatrixData {
  const { skills, thresholds } = loadCatalog();
  const employees = DEMO_LEVELS.map((level, index) => demoEmployee(level, index));
  const assessments = employees.flatMap(({ id }, person) =>
    skills.map((skill, index) => demoAssessment(skill, { employeeId: id, person, index })),
  );
  return { skills, employees, assessments, thresholds };
}
