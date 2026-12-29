import { isHeldBack, relationTo, type Viewer } from "../../../src/logic/review/access.ts";
import { discussionOf } from "../../../src/logic/review/discussion.ts";
import { scoreOf } from "../../../src/logic/review/score.ts";
import { canHostTalk } from "../../../src/logic/review/talk-host.ts";
import { strongTopics } from "../../../src/logic/review/topics.ts";
import type { TalkSheet } from "../../contract/talk.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { FOREIGN, refuseIf } from "../refusal.ts";
import { inTransaction, type Store } from "../store/database.ts";
import { writeView } from "../store/journal.ts";
import { readRequests } from "../store/requests.ts";
import { lastResult } from "../store/results.ts";
import { lockReview, type OpenedReview } from "../store/reviews.ts";
import { hasNewToIssue } from "./issue.ts";
import { basisOf, readCountedPairs, type WeighedPair, withoutWeight } from "./pairs.ts";
import { requestList } from "./request-list.ts";
import { headOf } from "./review-head.ts";
import { HELD_BACK } from "./work.ts";

type RatingsPart = Pick<
  TalkSheet,
  "score" | "strongTopics" | "pairCount" | "equalCount" | "toDiscuss" | "leadAbove" | "unratedCount"
>;

function ratingsPart(review: OpenedReview, pairs: readonly WeighedPair[]): RatingsPart {
  const { pairCount, equalCount, selfAbove, leadAbove } = discussionOf(pairs);
  return {
    score: scoreOf(basisOf(review), pairs),
    strongTopics: strongTopics(pairs),
    pairCount,
    equalCount,
    toDiscuss: selfAbove.map((pair) => withoutWeight(pair)),
    leadAbove: leadAbove.map((pair) => withoutWeight(pair)),
    unratedCount: pairs.filter(({ lead }) => lead === null).length,
  };
}

async function sheetOf(store: Store, viewer: Viewer, review: OpenedReview): Promise<TalkSheet> {
  const { row, skills } = review;
  const pairs = await readCountedPairs(store, viewer, review);
  const last = await lastResult(store, row.id);
  return {
    ...headOf(review),
    assignedLevel: row.assignedLevel,
    ...ratingsPart(review, pairs),
    agreement: row.agreement,
    requests: requestList(await readRequests(store, row.id), skills),
    canIssue: row.period.closedAt === null && hasNewToIssue(review, last),
  };
}

/**
The sheet of whoever leads the talk. It opens with the talk; the look goes into the journal.
*/
export function talkSheet(
  client: PrismaClient,
  viewer: Viewer,
  reviewId: string,
): Promise<TalkSheet> {
  return inTransaction(client, async (store) => {
    const review = await lockReview(store, reviewId);
    const { row, facts } = review;
    refuseIf(!canHostTalk(viewer, relationTo(viewer, row)), FOREIGN);
    refuseIf(isHeldBack(viewer, row, facts), HELD_BACK);
    refuseIf(!facts.isTalkOpen, "Сначала начните разговор");
    const sheet = await sheetOf(store, viewer, review);
    await writeView(store, viewer.personId, row);
    return sheet;
  });
}
