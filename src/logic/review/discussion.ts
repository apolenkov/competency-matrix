/**
What the tech lead and the employee talk about.
*/
import { isLeadAbove } from "./growth.ts";
import type { SkillPair } from "./score.ts";

interface Discussion<Row> {
  readonly pairCount: number;
  readonly equalCount: number;
  /**
  The employee rated higher.
  */
  readonly selfAbove: readonly Row[];
  readonly leadAbove: readonly Row[];
}

function isSelfAbove({ self, lead }: SkillPair): boolean {
  return self !== null && lead !== null && self > lead;
}

/**
Splits the skills with two ratings; the heaviest skills go first.
*/
export function discussionOf<Row extends SkillPair>(pairs: readonly Row[]): Discussion<Row> {
  const compared = pairs
    .filter(({ self, lead }) => self !== null && lead !== null)
    .toSorted((a, b) => b.weight - a.weight);
  return {
    pairCount: compared.length,
    equalCount: compared.filter(({ self, lead }) => self === lead).length,
    selfAbove: compared.filter((pair) => isSelfAbove(pair)),
    leadAbove: compared.filter((pair) => isLeadAbove(pair)),
  };
}
