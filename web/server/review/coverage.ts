/**
Numeric coverage determines how complete the score is. A sent refusal still counts as an
answer for the stage of the review.
*/
import { mainSkills } from "../../../src/logic/review/main-skills.ts";
import type { Marks } from "../../../src/logic/review/score.ts";
import type { ReviewFacts } from "../../../src/logic/review/stage.ts";
import type { Competency } from "../../../src/logic/unified-model.ts";

interface AdminAnswer {
  readonly skillId: string;
  readonly cannotRate: boolean;
}

/**
The skills with a number that counts: a sent one of the tech lead, or the sent one of the
administrator, which stands in its place. Without a tech lead the sent self-rating counts.
*/
export function numericOf(
  { filled, isWithoutLead = false }: Pick<ReviewFacts, "filled" | "isWithoutLead">,
  overrides: readonly AdminAnswer[],
): ReadonlySet<string> {
  const replaced = new Set(overrides.map(({ skillId }) => skillId));
  const numeric = new Set(
    filled
      .filter(
        (r) =>
          (isWithoutLead || r.side === "LEAD") &&
          r.isSent &&
          !r.cannotRate &&
          !replaced.has(r.skillId),
      )
      .map((r) => r.skillId),
  );
  for (const mark of overrides) if (!mark.cannotRate) numeric.add(mark.skillId);
  return numeric;
}

function isCovered(numeric: ReadonlySet<string>, ids: readonly string[]): boolean {
  return ids.length > 0 && ids.every((id) => numeric.has(id));
}

// Only sent or issued pairs reach this check. Use self marks when they alone count.
export function hasMainMarks(
  ids: readonly string[],
  pairs: readonly Marks[] | null,
  isSelfOnly: boolean,
): boolean {
  if (pairs === null) return false;
  const side = isSelfOnly ? "self" : "lead";
  const numeric = pairs.filter((pair) => pair[side] !== null).map(({ id }) => id);
  return isCovered(new Set(numeric), ids);
}

export function isRoleCovered(
  numeric: ReadonlySet<string>,
  skills: readonly Competency[],
  role: number,
): boolean {
  return isCovered(
    numeric,
    mainSkills(skills, role).map(({ id }) => id),
  );
}
