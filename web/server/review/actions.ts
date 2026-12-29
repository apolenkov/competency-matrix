import { canRecallSending, relationTo, type Viewer } from "../../../src/logic/review/access.ts";
import { type ReviewFacts, sentBy } from "../../../src/logic/review/stage.ts";
import { RATINGS } from "../../contract/sheet.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { FOREIGN, refuseIf } from "../refusal.ts";
import { inTransaction, type Store } from "../store/database.ts";
import { noteDraft } from "../store/draft-runs.ts";
import { didChangeDraft } from "../store/drafts.ts";
import { markSent, markUnsent } from "../store/rating-sends.ts";
import { type Author, type NewRating, readRatings } from "../store/ratings.ts";
import { lockReview, type OpenedReview, requireSheetSkills, stateOf } from "../store/reviews.ts";
import { refuseWhileHidden } from "./work.ts";

interface Work {
  readonly store: Store;
  readonly review: OpenedReview;
  readonly author: Author;
}

const NO_RECALL = "Отозвать отправку сейчас нельзя";

interface AuthorTarget {
  readonly viewer: Viewer;
  readonly reviewId: string;
  /**
  The refusal while the talk or the result, hidden from the viewer, stops the answers.
  */
  readonly stopped?: string;
}

/**
Locks the review, finds whose side the person writes, and refuses everyone else.
*/
function asAuthor<T>(
  client: PrismaClient,
  target: AuthorTarget,
  work: (context: Work) => Promise<T>,
): Promise<T> {
  const { viewer, reviewId, stopped } = target;
  return inTransaction(client, async (store) => {
    const review = await lockReview(store, reviewId);
    refuseIf(relationTo(viewer, review.row) !== "reviewer", FOREIGN);
    refuseIf(review.row.period.closedAt !== null, "Итоги уже подведены");
    refuseWhileHidden(viewer, review, stopped);
    refuseIf(review.facts.isIssued, "Итог уже выдан");
    refuseIf(review.facts.isTalkOpen, "Разговор начат, оценки меняют только по просьбе ведущего");
    return work({
      store,
      review,
      author: { reviewId, side: "LEAD", authorId: viewer.personId },
    });
  });
}

export function saveRatings(
  client: PrismaClient,
  target: { readonly viewer: Viewer; readonly reviewId: string },
  ratings: readonly NewRating[],
): Promise<void> {
  return asAuthor(client, target, async ({ store, review, author }) => {
    requireSheetSkills(
      review,
      ratings.map(({ skillId }) => skillId),
    );
    const sent = sentBy(review.facts, author.side);
    const changed: string[] = [];
    for (const rating of ratings) {
      refuseIf(sent.has(rating.skillId), "Эта оценка уже отправлена");
      refuseIf(
        rating.cannotRate === true && rating.value != null,
        "Либо оценка, либо «не могу оценить»",
      );
      if (await didChangeDraft(store, author, rating)) changed.push(rating.skillId);
    }
    await noteDraft(store, author, changed);
  });
}

const SCALE = new Set<number | null>(RATINGS);

async function answered({ store, author }: Work): Promise<ReadonlySet<string>> {
  const rows = await readRatings(store, author.reviewId, {
    self: new Set(),
    lead: "all",
  });
  const ready = rows.filter(({ value, cannotRate, note }) =>
    cannotRate ? note.trim() !== "" : SCALE.has(value),
  );
  return new Set(ready.map(({ skillId }) => skillId));
}

/**
What one sending of the tech lead adds. With the earlier ones it covers the main skills, or nothing is sent.
*/
function addedByLead(
  facts: ReviewFacts,
  ready: ReadonlySet<string>,
  skillIds: readonly string[],
): readonly string[] {
  const sent = sentBy(facts, "LEAD");
  const added = skillIds.filter((id) => ready.has(id) && !sent.has(id));
  const covered = sent.union(new Set(added));
  refuseIf(
    facts.mainSkillIds.some((id) => !covered.has(id)),
    "Сначала ответьте по всем главным навыкам",
  );
  refuseIf(added.length === 0, "Нет новых оценок для отправки");
  return added;
}

export interface Sending {
  readonly skillIds: readonly string[];
  readonly blanks?: "zero" | undefined;
}

export function sendRatings(
  client: PrismaClient,
  target: { readonly viewer: Viewer; readonly reviewId: string },
  { skillIds, blanks }: Sending,
): Promise<void> {
  return asAuthor(client, target, async (work) => {
    const { store, review, author } = work;
    refuseIf(blanks === "zero", "Пустые навыки оцените сами");
    requireSheetSkills(review, skillIds);
    const filled = await answered(work);
    const ready = filled.intersection(review.sheetIds);
    const chosen = addedByLead(review.facts, ready, skillIds);
    await markSent(store, author, { skillIds: chosen, requiredIds: review.facts.skillIds });
  });
}

/**
One refusal for every reason, and none of them depends on the other side.
*/
export function recallRatings(
  client: PrismaClient,
  target: { readonly viewer: Viewer; readonly reviewId: string },
): Promise<void> {
  return asAuthor(client, { ...target, stopped: NO_RECALL }, async ({ store, review, author }) => {
    const isAllowed = canRecallSending(target.viewer, author.side, stateOf(review));
    refuseIf(!isAllowed, NO_RECALL);
    await markUnsent(store, author, {
      skillIds: review.sheetIds,
      requiredIds: review.facts.skillIds,
    });
  });
}
