import { required } from "../required.ts";
import type { Competency } from "../unified-model.ts";

/**
A preliminary result needs the skills that together hold this share of the weight.
*/
const MAIN_SHARE = 0.7;
const PERCENT = 100;
/**
Weights are fractions, so their sum misses the share by a hair.
*/
const TOLERANCE = 1e-6;

export function weightIn(skill: Competency, role: number): number {
  return required(skill.weights[role], skill.id);
}

/**
Skills that count in the role, in the order of the catalogue.
*/
export function roleSkills(skills: readonly Competency[], role: number): Competency[] {
  return skills.filter((skill) => weightIn(skill, role) > 0);
}

/**
The fewest skills, heaviest first, that hold 70 % of the weight of the role.
*/
export function mainSkills(skills: readonly Competency[], role: number): Competency[] {
  const heaviest = roleSkills(skills, role).toSorted(
    (a, b) => weightIn(b, role) - weightIn(a, role),
  );
  const total = heaviest.reduce((sum, skill) => sum + weightIn(skill, role), 0);
  let sum = 0;
  const end = heaviest.findIndex((skill) => {
    sum += weightIn(skill, role);
    return sum >= total * MAIN_SHARE - TOLERANCE;
  });
  return heaviest.slice(0, end + 1);
}

function totalWeight(skills: readonly Competency[], role: number): number {
  return skills.reduce((sum, skill) => sum + weightIn(skill, role), 0);
}

/**
The share of the points of the role that the main skills really hold, in whole percent, rounded down.
*/
export function mainShare(skills: readonly Competency[], role: number): number {
  const held = totalWeight(mainSkills(skills, role), role);
  return Math.floor((held / totalWeight(skills, role)) * PERCENT + TOLERANCE);
}
