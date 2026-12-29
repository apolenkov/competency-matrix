/**
The group of a tech lead: their own people and their own marks. Nothing here depends on a self-rating.
*/
import type { Viewer } from "../../../src/logic/review/access.ts";
import { sentBy } from "../../../src/logic/review/stage.ts";
import { weakTopics } from "../../../src/logic/review/topics.ts";
import type { GroupSheet } from "../../contract/group.ts";
import type { Store } from "../store/database.ts";
import { readRatings } from "../store/ratings.ts";
import { currentReviews, type OpenedReview } from "../store/reviews.ts";
import { pairsOf, type WeighedPair } from "./pairs.ts";
import { periodTitle } from "./wording.ts";

/**
The own sent marks, in both places of a pair: the means of the topics are those of the tech lead alone.
*/
async function ownMarks(store: Store, review: OpenedReview): Promise<WeighedPair[]> {
  const readable = { self: new Set<string>(), lead: "all" as const };
  const rows = await readRatings(store, review.row.id, readable);
  const sent = rows.filter(({ sentAt }) => sentAt !== null);
  return pairsOf(review, sent).map((pair) => ({ ...pair, self: pair.lead }));
}

function rowOf({ row, facts }: OpenedReview): GroupSheet["people"][number] {
  const sheetIds = new Set(facts.skillIds);
  return {
    reviewId: row.id,
    name: row.person.name,
    answered: { done: sentBy(facts, "LEAD").intersection(sheetIds).size, total: sheetIds.size },
  };
}

/**
The people this tech lead checks in the open period, or null when there is nobody.
*/
export async function groupSheet(store: Store, viewer: Viewer): Promise<GroupSheet | null> {
  const reviews = await currentReviews(store, { reviewerId: viewer.personId });
  const [first] = reviews;
  if (first === undefined) return null;
  const marks: WeighedPair[][] = [];
  for (const review of reviews) marks.push(await ownMarks(store, review));
  const { period } = first.row;
  const people = reviews.map((review) => rowOf(review));
  return {
    periodTitle: periodTitle(period.code),
    people,
    topics: { people: people.map(({ name }) => name), rows: weakTopics(marks) },
  };
}
