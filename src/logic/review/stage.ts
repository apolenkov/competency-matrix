/**
The stage of a review, worked out from what is sent.
*/

/**
One filled rating without its value.
*/
export interface FilledSkill {
  readonly skillId: string;
  readonly side: "SELF" | "LEAD";
  readonly isSent: boolean;
  readonly cannotRate: boolean;
  /**
  Who wrote it: a tech lead who takes over has not sent the ratings of the former one.
  null for ratings loaded from a book, which names no lead.
  */
  readonly authorId: string | null;
}

export type Stage = "filling" | "waiting" | "talking" | "issued" | "reconsidering";

export interface ReviewFacts {
  /**
  Skills with a weight in the role.
  */
  readonly skillIds: readonly string[];
  /**
  The heaviest of them: enough for a preliminary result.
  */
  readonly mainSkillIds: readonly string[];
  readonly filled: readonly FilledSkill[];
  /**
  Skills the administrator has answered in place of the tech lead. Absent until the viewer may learn of the
  grade: the answers of the administrator are never told to the person or to a blind tech lead.
  */
  readonly adminSent?: ReadonlySet<string>;
  /**
  Nobody is assigned to check this person: the self-rating counts alone and nobody is awaited.
  */
  readonly isWithoutLead?: boolean;
  readonly isTalkOpen: boolean;
  readonly isIssued: boolean;
  readonly hasAcceptedRequest: boolean;
}

export function sentBy(facts: ReviewFacts, side: FilledSkill["side"]): ReadonlySet<string> {
  return new Set(
    facts.filled.filter((row) => row.side === side && row.isSent).map(({ skillId }) => skillId),
  );
}

function hasAll(sent: ReadonlySet<string>, skillIds: readonly string[]): boolean {
  return skillIds.every((id) => sent.has(id));
}

export function isSelfSent(facts: ReviewFacts): boolean {
  return hasAll(sentBy(facts, "SELF"), facts.skillIds);
}

/**
Every main skill has the mark that counts: the administrator's one, or the tech lead's one. Without a
tech lead the sent self-rating is enough.
*/
export function isLeadSent(facts: ReviewFacts): boolean {
  if (facts.isWithoutLead === true && isSelfSent(facts)) return true;
  const sent = sentBy(facts, "LEAD");
  return facts.mainSkillIds.every((id) => sent.has(id) || facts.adminSent?.has(id) === true);
}

export function stageOf(facts: ReviewFacts): Stage {
  if (facts.isIssued) return facts.hasAcceptedRequest ? "reconsidering" : "issued";
  if (!isSelfSent(facts)) return "filling";
  return isLeadSent(facts) ? "talking" : "waiting";
}
