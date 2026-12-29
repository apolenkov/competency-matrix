/**
The skills of a review with the ratings the viewer may read. Nothing else leaves the database.
*/
import { canReadGrade, readableRatings, type Viewer } from "../../../src/logic/review/access.ts";
import { weightIn } from "../../../src/logic/review/main-skills.ts";
import type { Basis } from "../../../src/logic/review/score.ts";
import { LEVEL_NAMES, TOTAL_WEIGHT } from "../../../src/logic/unified-model.ts";
import type { PairedSkill, Threshold } from "../../contract/result.ts";
import { type AdminRating, readAdminRatings } from "../store/admin-ratings.ts";
import type { PeriodCatalog } from "../store/catalog.ts";
import type { Store } from "../store/database.ts";
import { readRatings, type Side, type StoredRating } from "../store/ratings.ts";
import { countedAdmin, countedMarks, type OpenedReview } from "../store/reviews.ts";

type RatingMap = ReadonlyMap<string, StoredRating>;

/**
The weight goes into the issued copy and the means, not to the screen.
*/
export interface WeighedPair extends PairedSkill {
  readonly weight: number;
}

function bySkill(rows: readonly StoredRating[], side: Side): RatingMap {
  return new Map(rows.filter((row) => row.side === side).map((row) => [row.skillId, row]));
}

export function basisOf({ catalog, role }: OpenedReview): Basis {
  const { skills, thresholds, levelNames } = catalog;
  return { skills, thresholds, levelNames, role };
}

export function thresholdsOf({ thresholds, levelNames }: PeriodCatalog): Threshold[] {
  return thresholds.map((share, index) => ({
    level: (levelNames ?? LEVEL_NAMES)[index] ?? "",
    from: Math.round(share * TOTAL_WEIGHT),
  }));
}

export function pairsOf(
  { skills: own, role, row }: OpenedReview,
  rows: readonly StoredRating[],
  skills: OpenedReview["skills"] = own,
): WeighedPair[] {
  const { hasLead } = countedMarks(row);
  const [self, lead] = [bySkill(rows, "SELF"), bySkill(hasLead ? rows : [], "LEAD")];
  return skills.map((skill) => ({
    id: skill.id,
    name: skill.name,
    topic: skill.block,
    weight: weightIn(skill, role),
    self: self.get(skill.id)?.value ?? null,
    selfNote: self.get(skill.id)?.note ?? "",
    lead: lead.get(skill.id)?.value ?? null,
    leadNote: lead.get(skill.id)?.note ?? "",
  }));
}

/**
Drafts are here too: an administrator looks at everything.
*/
export async function readAllPairs(
  store: Store,
  viewer: Viewer,
  review: OpenedReview,
): Promise<WeighedPair[]> {
  const { row, facts } = review;
  return pairsOf(review, await readRatings(store, row.id, readableRatings(viewer, row, facts)));
}

/**
Scores, talks and results count only what is sent.
*/
async function readSentPairs(
  store: Store,
  viewer: Viewer,
  { review, skills }: { readonly review: OpenedReview; readonly skills: OpenedReview["skills"] },
): Promise<WeighedPair[]> {
  const { row, facts } = review;
  const rows = await readRatings(store, row.id, readableRatings(viewer, row, facts));
  return pairsOf(
    review,
    rows.filter(({ sentAt }) => sentAt !== null),
    skills,
  );
}

/**
The mark of the administrator acts in place of the tech lead's one; where they have sent nothing, the lead's
mark stands.
*/
export function withAdminMarks(
  pairs: readonly WeighedPair[],
  admin: readonly AdminRating[],
): WeighedPair[] {
  const sent = new Map(
    admin.filter(({ sentAt }) => sentAt !== null).map((rating) => [rating.skillId, rating]),
  );
  return pairs.map((pair) => {
    const own = sent.get(pair.id);
    return own === undefined ? pair : { ...pair, lead: own.value, leadNote: own.note };
  });
}

/**
The pairs a score and a result are made of. The mark of the administrator is read only for whom the rules
give the grade: never for the person themselves, nor for a tech lead ahead of the talk.
*/
async function countedPairs(
  store: Store,
  viewer: Viewer,
  scope: { readonly review: OpenedReview; readonly skills: OpenedReview["skills"] },
): Promise<WeighedPair[]> {
  const { review } = scope;
  const pairs = await readSentPairs(store, viewer, scope);
  if (!canReadGrade(viewer, review.row, review.facts)) return pairs;
  const admin = await readAdminRatings(store, { reviewId: review.row.id });
  return withAdminMarks(pairs, countedAdmin(review.row, admin));
}

export function readCountedPairs(
  store: Store,
  viewer: Viewer,
  review: OpenedReview,
): Promise<WeighedPair[]> {
  return countedPairs(store, viewer, { review, skills: review.skills });
}

/**
The same over the whole catalogue: the role of a person is picked by the points of all roles, so a skill
without a weight in the role of the review counts in another one.
*/
export function readCatalogPairs(
  store: Store,
  viewer: Viewer,
  review: OpenedReview,
): Promise<WeighedPair[]> {
  return countedPairs(store, viewer, { review, skills: review.catalog.skills });
}

export function withoutWeight(pair: WeighedPair): PairedSkill {
  const { id, name, topic, self, selfNote, lead, leadNote } = pair;
  return { id, name, topic, self, selfNote, lead, leadNote };
}
