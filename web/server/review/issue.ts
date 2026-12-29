import { growthOf, leadAboveGain } from "../../../src/logic/review/growth.ts";
import { scoreOf } from "../../../src/logic/review/score.ts";
import { isLeadSent } from "../../../src/logic/review/stage.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { refuseIf } from "../refusal.ts";
import { hasAdminDrafts } from "../store/admin-ratings.ts";
import { closeAccepted } from "../store/requests.ts";
import { addResult, type IssuedCopy, lastResult, type ResultContent } from "../store/results.ts";
import { countedMarks, type OpenedReview } from "../store/reviews.ts";
import { basisOf, readCountedPairs, thresholdsOf, type WeighedPair } from "./pairs.ts";
import { withAdminAnswers } from "./shown-state.ts";
import { periodTitle } from "./wording.ts";
import { asHost, type Target, type Work } from "./work.ts";

const NOT_SENT = "Есть неотправленные оценки администратора: сначала отправьте их";
const NOT_RATED = "Не по всем главным навыкам есть отправленная оценка";

/**
A new result needs a reason: a request that was accepted and is not closed by an issue yet.
*/
export function hasNewToIssue({ facts }: OpenedReview, last: IssuedCopy | null): boolean {
  return last === null || facts.hasAcceptedRequest;
}

/**
A full copy: the result is shown from it alone, so nothing that changes later can change it.
*/
function contentOf(review: OpenedReview, pairs: readonly WeighedPair[]): ResultContent {
  const { row, catalog } = review;
  const basis = basisOf(review);
  const growth = growthOf(basis, pairs);
  return {
    format: 1,
    personName: row.person.name,
    roleName: row.role,
    reviewerName: row.reviewer?.name ?? "",
    periodTitle: periodTitle(row.period.code),
    assignedLevel: row.assignedLevel,
    agreement: row.agreement,
    score: scoreOf(basis, pairs),
    thresholds: thresholdsOf(catalog),
    growth: { ...growth, steps: [...growth.steps] },
    leadAbove: { ...leadAboveGain(basis, pairs) },
    skills: [...pairs],
  };
}

/**
The administrator may change an answer after the talk has started, and a changed answer is a draft again. After the
first issue the administrator changes nothing, so a repeated one has nothing to wait for.
*/
async function refuseUnsent({ store, review }: Work, { viewer, reviewId }: Target): Promise<void> {
  // Where the self-rating counts alone the draft can neither go nor matter: it waits for the mode.
  const isWaiting =
    countedMarks(review.row).hasAdmin &&
    (await hasAdminDrafts(store, { reviewId }, review.sheetIds));
  refuseIf(isWaiting, NOT_SENT);
  const { facts } = await withAdminAnswers(store, viewer, review);
  refuseIf(!isLeadSent(facts), NOT_RATED);
}

export function issue(client: PrismaClient, target: Target): Promise<void> {
  const { reviewId, viewer } = target;
  return asHost(client, target, async (work) => {
    const { store, review } = work;
    refuseIf(!review.facts.isTalkOpen, "Сначала начните разговор");
    const last = await lastResult(store, reviewId);
    refuseIf(!hasNewToIssue(review, last), "После выдачи ничего не изменилось");
    if (last === null) await refuseUnsent(work, target);
    const pairs = await readCountedPairs(store, viewer, review);
    await addResult(store, {
      reviewId,
      issuedById: viewer.personId,
      number: (last?.number ?? 0) + 1,
      content: contentOf(review, pairs),
    });
    await closeAccepted(store, reviewId);
  });
}
