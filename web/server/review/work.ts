import {
  canReadGrade,
  isHeldBack,
  type Relation,
  relationTo,
  type Viewer,
} from "../../../src/logic/review/access.ts";
import { canHostTalk } from "../../../src/logic/review/talk-host.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { FOREIGN, refuseIf } from "../refusal.ts";
import { inTransaction, type Store } from "../store/database.ts";
import { lockReview, type OpenedReview } from "../store/reviews.ts";

export const HELD_BACK = "Сначала отправьте свои оценки по всем навыкам";

const NOT_NOW = "Изменить ответы сейчас нельзя";

/**
A started talk and an issued result stop the answers with one refusal for whoever the stage is hidden from:
the employee, the tech lead and the administrator who has not answered every skill. It names neither of the two.
*/
export function refuseWhileHidden(
  viewer: Viewer,
  { row, facts }: OpenedReview,
  words: string = NOT_NOW,
): void {
  const isStopped = facts.isTalkOpen || facts.isIssued;
  refuseIf(isStopped && !canReadGrade(viewer, row, facts), words);
}

export interface Target {
  readonly viewer: Viewer;
  readonly reviewId: string;
}

export interface Work {
  readonly store: Store;
  readonly review: OpenedReview;
  readonly relation: Relation;
}

export type Allowed = (viewer: Viewer, relation: Relation) => boolean;

export const isEmployee: Allowed = (_, relation) => relation === "self";
export const isTechLead: Allowed = (_, relation) => relation === "reviewer";

/**
Locks the review and lets in only the named people. Everyone else gets one answer whatever the stage is,
and nothing changes in a closed period.
*/
export function onReview<T>(
  client: PrismaClient,
  target: Target & { readonly allowed: Allowed },
  work: (context: Work) => Promise<T>,
): Promise<T> {
  const { viewer, reviewId, allowed } = target;
  return inTransaction(client, async (store) => {
    const review = await lockReview(store, reviewId);
    const relation = relationTo(viewer, review.row);
    refuseIf(!allowed(viewer, relation), FOREIGN);
    refuseIf(review.row.period.closedAt !== null, "Итоги уже подведены");
    return work({ store, review, relation });
  });
}

/**
An action of whoever leads the talk.
*/
export function asHost<T>(
  client: PrismaClient,
  target: Target,
  work: (context: Work) => Promise<T>,
): Promise<T> {
  return onReview(client, { ...target, allowed: canHostTalk }, (context) => {
    const { row, facts } = context.review;
    refuseIf(isHeldBack(target.viewer, row, facts), HELD_BACK);
    return work(context);
  });
}
