import { z } from "zod";

import { recallRatings, saveRatings, sendRatings } from "../review/actions.ts";
import { adminProcedures } from "./admin-procedures.ts";
import { catalogProcedures, dictionaryProcedures } from "./catalog-procedures.ts";
import { historyProcedures } from "./history-procedures.ts";
import { peopleProcedures } from "./people-procedures.ts";
import { personProcedures } from "./person-procedures.ts";
import { personalProcedures } from "./personal-procedures.ts";
import { api, id, rating, review, signedIn } from "./procedure.ts";
import { talkProcedures } from "./talk-procedures.ts";
import { teamsProcedures } from "./teams-procedures.ts";

const MOST_SKILLS = 300;

const skillIds = z.array(id).max(MOST_SKILLS);
const blanks = z.literal("zero").optional();
const ratingList = z.array(rating).min(1).max(MOST_SKILLS);

export const appRouter = api.router({
  save: signedIn
    .input(review.extend({ ratings: ratingList }))
    .mutation(({ ctx: { client, viewer }, input: { reviewId, ratings } }) =>
      saveRatings(client, { viewer, reviewId }, ratings),
    ),
  send: signedIn
    .input(review.extend({ skillIds, blanks }))
    .mutation(({ ctx: { client, viewer }, input }) =>
      sendRatings(client, { viewer, reviewId: input.reviewId }, input),
    ),
  recall: signedIn
    .input(review)
    .mutation(({ ctx: { client, viewer }, input: { reviewId } }) =>
      recallRatings(client, { viewer, reviewId }),
    ),
  ...historyProcedures,
  ...talkProcedures,
  ...adminProcedures,
  ...teamsProcedures,
  ...personProcedures,
  ...personalProcedures,
  ...peopleProcedures,
  ...catalogProcedures,
  ...dictionaryProcedures,
});

export type AppRouter = typeof appRouter;
