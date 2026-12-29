/**
The talk: whoever leads it opens it, writes what was agreed and asks the tech lead to correct a mark; the tech
lead corrects.
*/
import { isLeadSent, isSelfSent } from "../../../src/logic/review/stage.ts";
import type { Correction } from "../../contract/result.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { refuseIf } from "../refusal.ts";
import { changeSent } from "../store/rating-sends.ts";
import { readRatings } from "../store/ratings.ts";
import { addRequest, askedCorrections, readRequests } from "../store/requests.ts";
import { markTalkOpened, writeAgreement } from "../store/reviews.ts";
import { withAdminAnswers } from "./shown-state.ts";
import { asHost, isTechLead, onReview, type Target, type Work } from "./work.ts";

const LONGEST_AGREEMENT = 1000;
const NOT_ASKED = "Поправить можно только навык, о поправке которого просил ведущий разговора";
const NOT_STARTED = "Сначала начните разговор";

export function openTalk(client: PrismaClient, target: Target): Promise<void> {
  return asHost(client, target, async ({ store, review }) => {
    if (review.row.talkOpenedAt !== null) return;
    // The marks of the tech lead first: a refusal must not tell them about the self-rating before they are sent.
    // The administrator's answers stand in their place, as everywhere the marks count.
    const { facts } = await withAdminAnswers(store, target.viewer, review);
    refuseIf(!isLeadSent(facts), "Лид ещё не отправил оценки по всем главным навыкам");
    refuseIf(!isSelfSent(review.facts), "Сотрудник ещё не отправил самооценку");
    await markTalkOpened(store, target.reviewId);
  });
}

export function saveAgreement(
  client: PrismaClient,
  target: Target,
  agreement: string,
): Promise<void> {
  const text = agreement.trim();
  return asHost(client, target, async ({ store, review }) => {
    const { isIssued, hasAcceptedRequest } = review.facts;
    refuseIf(isIssued && !hasAcceptedRequest, "Итог уже выдан");
    refuseIf(text.length > LONGEST_AGREEMENT, `Не больше ${LONGEST_AGREEMENT} знаков`);
    await writeAgreement(store, target.reviewId, text);
  });
}

export function requestCorrection(
  client: PrismaClient,
  target: Target,
  { skillId, reason }: { readonly skillId: string; readonly reason: string },
): Promise<void> {
  const reply = reason.trim();
  const { reviewId } = target;
  return asHost(client, target, async ({ store, review }) => {
    refuseIf(!review.facts.isTalkOpen, NOT_STARTED);
    refuseIf(!review.facts.skillIds.includes(skillId), "Этого навыка нет в роли");
    refuseIf(reply === "", "Напишите, что поправить");
    const requests = await readRequests(store, reviewId);
    // The employee's own request about the skill does not stand in the way of the administrator's one.
    const isAsked = requests.some(
      (row) => row.byAdmin && row.skillId === skillId && row.closedAt === null,
    );
    refuseIf(isAsked, "По этому навыку просьба уже есть");
    await addRequest(store, { reviewId, skillId, reply, byAdmin: true, isAccepted: true });
  });
}

/**
The mark the tech lead has sent; null when there is none, "cannot rate" included.
*/
async function sentMark({ store, review }: Work, skillId: string): Promise<number | null> {
  const readable = { self: new Set<string>(), lead: new Set([skillId]) };
  const rows = await readRatings(store, review.row.id, readable);
  return rows.find(({ sentAt }) => sentAt !== null)?.value ?? null;
}

export function correct(
  client: PrismaClient,
  target: Target,
  { skillId, value, reason }: Correction,
): Promise<void> {
  const { viewer, reviewId } = target;
  const why = reason.trim();
  return onReview(client, { ...target, allowed: isTechLead }, async (work) => {
    const asked = await askedCorrections(work.store, reviewId);
    const isAsked = asked.some((row) => row.skillId === skillId);
    refuseIf(!isAsked, NOT_ASKED);
    refuseIf(why === "", "Напишите, почему меняете оценку");
    const from = await sentMark(work, skillId);
    refuseIf(from === value, "Оценка та же, менять нечего");
    const author = { reviewId, side: "LEAD" as const, authorId: viewer.personId };
    await changeSent(work.store, author, { skillId, from, to: value, reason: why });
  });
}
