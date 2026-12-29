/**
What the filters of the journal offer: everybody and every action of the whole history the reader may see. The
latest entries alone would never offer whoever has been quiet for long.
*/
import { CORRECTED, EVENT_WORDS, ISSUED, SENDING_WORDS } from "../review/journal-words.ts";
import type { Store } from "../store/database.ts";
import { eventKinds, type HiddenViews } from "../store/journal.ts";
import { namesOf } from "../store/people.ts";
import { correctionKinds, type Unseen } from "../store/ratings.ts";
import { issueKinds } from "../store/results.ts";
import { subjectsOf } from "../store/reviews.ts";
import { sendKinds } from "../store/sends.ts";

interface JournalOption {
  readonly id: string;
  readonly name: string;
}

export interface JournalChoices {
  /**
  Whom the journal speaks of: the choices of the person filter.
  */
  readonly people: readonly JournalOption[];
  /**
  The action words the journal holds: the choices of the action filter.
  */
  readonly actions: readonly string[];
}

/**
Whose limits the journal keeps.
*/
export interface JournalLimits {
  readonly unseen: Unseen;
  readonly hidden: HiddenViews;
}

interface Mention {
  readonly done: string;
  readonly people: readonly (string | null)[];
}

const byTitle = (a: string, b: string): number => a.localeCompare(b, "ru");

async function eventMentions(store: Store, hidden: HiddenViews): Promise<Mention[]> {
  const rows = await eventKinds(store, hidden);
  return rows.map(({ action, actorId, targetId, fromReviewerId, toReviewerId }) => ({
    done: EVENT_WORDS[action],
    people: [actorId, targetId, fromReviewerId, toReviewerId],
  }));
}

/**
The work on ratings names its author; whose review it is stands in the review.
*/
async function ratingMentions(store: Store, unseen: Unseen): Promise<Mention[]> {
  const sends = await sendKinds(store, unseen);
  const corrections = await correctionKinds(store, unseen);
  const issues = await issueKinds(store, unseen);
  const rows = [
    ...sends.map(({ reviewId, authorId, side, kind }) => ({
      reviewId,
      by: authorId,
      done: SENDING_WORDS[side === "SELF" ? "SELF" : "LEAD"][kind],
    })),
    ...corrections.map(({ reviewId, actorId }) => ({ reviewId, by: actorId, done: CORRECTED })),
    ...issues.map(({ reviewId, issuedById }) => ({ reviewId, by: issuedById, done: ISSUED })),
  ];
  const subjects = await subjectsOf(store, rows);
  return rows.map(({ reviewId, by, done }) => ({
    done,
    people: [by, subjects.get(reviewId) ?? null],
  }));
}

export async function choicesOf(
  store: Store,
  { unseen, hidden }: JournalLimits,
): Promise<JournalChoices> {
  const mentions = [
    ...(await eventMentions(store, hidden)),
    ...(await ratingMentions(store, unseen)),
  ];
  const ids = mentions.flatMap(({ people }) => people).filter((id) => id !== null);
  const names = await namesOf(store, ids);
  return {
    people: Array.from(names, ([id, name]) => ({ id, name })).toSorted((a, b) =>
      byTitle(a.name, b.name),
    ),
    actions: [...new Set(mentions.map(({ done }) => done))].toSorted(byTitle),
  };
}
