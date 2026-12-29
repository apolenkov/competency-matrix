/**
From the talk to the result and the reconsideration. The actions decide who may do what.
*/
import { z } from "zod";

import type { Rating } from "../../contract/sheet.ts";
import { issue } from "../review/issue.ts";
import { answer, ask } from "../review/request-actions.ts";
import { correct, openTalk, requestCorrection, saveAgreement } from "../review/talk-actions.ts";
import { id, review, signedIn, text } from "./procedure.ts";

const HIGHEST = 3;
const rating: z.ZodType<Rating> = z.literal([0, 1, 2, HIGHEST]);

export const talkProcedures = {
  openTalk: signedIn
    .input(review)
    .mutation(({ ctx: { client, viewer }, input }) => openTalk(client, { viewer, ...input })),
  saveAgreement: signedIn
    .input(review.extend({ agreement: text }))
    .mutation(({ ctx: { client, viewer }, input: { reviewId, agreement } }) =>
      saveAgreement(client, { viewer, reviewId }, agreement),
    ),
  requestCorrection: signedIn
    .input(review.extend({ skillId: id, reason: text }))
    .mutation(({ ctx: { client, viewer }, input: { reviewId, ...request } }) =>
      requestCorrection(client, { viewer, reviewId }, request),
    ),
  correct: signedIn
    .input(review.extend({ skillId: id, value: rating, reason: text }))
    .mutation(({ ctx: { client, viewer }, input: { reviewId, ...correction } }) =>
      correct(client, { viewer, reviewId }, correction),
    ),
  issue: signedIn
    .input(review)
    .mutation(({ ctx: { client, viewer }, input }) => issue(client, { viewer, ...input })),
  ask: signedIn
    .input(review.extend({ skillId: id, example: text }))
    .mutation(({ ctx: { client, viewer }, input: { reviewId, ...request } }) =>
      ask(client, { viewer, reviewId }, request),
    ),
  answer: signedIn
    .input(review.extend({ requestId: id, isAccepted: z.boolean(), reply: text }))
    .mutation(({ ctx: { client, viewer }, input: { reviewId, requestId, ...reply } }) =>
      answer(client, { viewer, reviewId, requestId }, reply),
    ),
};
