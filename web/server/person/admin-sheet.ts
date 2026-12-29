/**
The administrator's own rating of a person. It stands on the ADMIN side of the same review:
only the administrator reads it, and where they have sent a mark it acts in place of the tech
lead's one. The sheet itself lives in review/sheets.ts; here go the rights and the writes.
*/
import { relationTo, type Viewer } from "../../../src/logic/review/access.ts";
import { sentBy } from "../../../src/logic/review/stage.ts";
import type { LeadSheet } from "../../contract/sheet.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { asAdmin } from "../admin/work.ts";
import { FOREIGN, Refusal, refuseIf } from "../refusal.ts";
import { skillCount } from "../review/journal-words.ts";
import { adminSheetOf } from "../review/sheets.ts";
import { refuseWhileHidden } from "../review/work.ts";
import {
  didChangeAdminDraft,
  markAdminSent,
  readAdminRatings,
  unexplainedByAdmin,
} from "../store/admin-ratings.ts";
import type { Store } from "../store/database.ts";
import { noteDraft } from "../store/draft-runs.ts";
import { writeDecision } from "../store/journal.ts";
import { type NewRating } from "../store/ratings.ts";
import {
  countedMarks,
  currentReviewOf,
  lockReview,
  type OpenedReview,
  requireSheetSkills,
} from "../store/reviews.ts";

const SELF_ONLY = "Этого человека оценивают только по самооценке";

interface Target {
  readonly viewer: Viewer;
  readonly reviewId: string;
}

/**
Only the administrator writes this side, and the same walls hold as for the tech lead's one.
*/
async function asAdminAuthor<T>(
  store: Store,
  { viewer, reviewId }: Target,
  work: (review: OpenedReview) => Promise<T>,
): Promise<T> {
  const review = await lockReview(store, reviewId);
  // An administrator rates anybody but themselves, whether they check the person or not.
  refuseIf(relationTo(viewer, review.row) === "self", FOREIGN);
  refuseIf(review.row.period.closedAt !== null, "Итоги уже подведены");
  refuseWhileHidden(viewer, review);
  // A rating that does not count is not taken in silence.
  refuseIf(!countedMarks(review.row).hasAdmin, SELF_ONLY);
  refuseIf(review.facts.isIssued, "Итог уже выдан");
  return await work(review);
}

export function adminSaveRatings(
  client: PrismaClient,
  target: Target,
  ratings: readonly NewRating[],
): Promise<void> {
  return asAdmin(client, target.viewer, (store) =>
    asAdminAuthor(store, target, async (review) => {
      requireSheetSkills(
        review,
        ratings.map(({ skillId }) => skillId),
      );
      const author = { reviewId: target.reviewId, authorId: target.viewer.personId };
      const changed: string[] = [];
      for (const rating of ratings) {
        refuseIf(
          rating.cannotRate === true && rating.value != null,
          "Либо оценка, либо «не могу оценить»",
        );
        if (await didChangeAdminDraft(store, author, rating)) changed.push(rating.skillId);
      }
      await noteDraft(store, { ...author, side: "ADMIN" }, changed);
    }),
  );
}

interface Answered {
  readonly ready: ReadonlySet<string>;
  readonly sent: ReadonlySet<string>;
}

async function answeredByAdmin(store: Store, reviewId: string): Promise<Answered> {
  const rows = await readAdminRatings(store, { reviewId });
  const silent = new Set(await unexplainedByAdmin(store, { reviewId }));
  const filled = rows.filter(({ value, cannotRate }) => value !== null || cannotRate);
  return {
    ready: new Set(
      filled.filter(({ skillId }) => !silent.has(skillId)).map(({ skillId }) => skillId),
    ),
    sent: new Set(rows.filter(({ sentAt }) => sentAt !== null).map(({ skillId }) => skillId)),
  };
}

async function sendAsAdmin(
  store: Store,
  { viewer, reviewId }: Target,
  { targetId, skillIds }: { readonly targetId: string; readonly skillIds: readonly string[] },
): Promise<void> {
  const actorId = viewer.personId;
  const count = await markAdminSent(store, { reviewId, authorId: actorId }, skillIds);
  const subject = skillCount(count);
  const action = "RATE_AS_ADMIN";
  await writeDecision(store, { actorId, action, reviewId, targetId, subject, at: new Date() });
}

export function adminSendRatings(
  client: PrismaClient,
  target: Target,
  skillIds: readonly string[],
): Promise<void> {
  const { reviewId } = target;
  return asAdmin(client, target.viewer, async (store) =>
    asAdminAuthor(store, target, async (review) => {
      requireSheetSkills(review, skillIds);
      const { ready, sent } = await answeredByAdmin(store, reviewId);
      const added = skillIds.filter((id) => ready.has(id) && !sent.has(id));
      // The sent marks of the tech lead count where the administrator has changed nothing.
      const covered = sent.union(new Set(added)).union(sentBy(review.facts, "LEAD"));
      refuseIf(
        review.facts.mainSkillIds.some((id) => !covered.has(id)),
        "Сначала ответьте по всем главным навыкам",
      );
      refuseIf(added.length === 0, "Нет новых оценок для отправки");
      await sendAsAdmin(store, target, { targetId: review.row.personId, skillIds: added });
    }),
  );
}

/**
The administrator's sheet of the person: the open period, with the administrator's own answers,
and the tech lead's sent marks where the administrator has written nothing.
*/
export function adminSheetForPerson(
  client: PrismaClient,
  viewer: Viewer,
  personId: string,
): Promise<LeadSheet> {
  return asAdmin(client, viewer, async (store) => {
    const opened = await currentReviewOf(store, personId);
    if (opened === null) throw new Refusal(FOREIGN);
    return await asAdminAuthor(store, { viewer, reviewId: opened.row.id }, (review) =>
      adminSheetOf(store, viewer, review),
    );
  });
}
