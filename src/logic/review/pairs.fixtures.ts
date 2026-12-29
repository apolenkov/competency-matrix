import type { Competency } from "../unified-model.ts";
import type { Basis, SkillPair } from "./score.ts";

const MIDDLE = 0.4;
const SENIOR = 0.7;
const HIGHEST = 0.85;

export function pair(id: string, weight: number, marks: readonly (number | null)[]): SkillPair {
  const [self = null, lead = null] = marks;
  return { id, name: id, topic: id.slice(0, 1), weight, self, lead };
}

/**
A catalogue of one role that holds exactly these skills.
*/
export function basisFor(pairs: readonly SkillPair[]): Basis {
  const skills = pairs.map(({ id, name, topic, weight }): Competency => ({
    id,
    name,
    block: topic,
    sourceBlock: "",
    sourceName: "",
    weights: [weight],
  }));
  return { skills, thresholds: [0, MIDDLE, SENIOR, HIGHEST], role: 0 };
}

export function skill(id: string, weights: readonly number[]): Competency {
  return {
    id,
    block: "Тема",
    name: `Навык ${id}`,
    sourceBlock: "",
    sourceName: "",
    weights: [...weights],
  };
}
