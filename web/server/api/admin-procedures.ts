/**
Decisions of an administrator; each goes into the journal.
*/
import { z } from "zod";

import { closePeriod, openPeriod } from "../admin/period-actions.ts";
import { checkpointPeriod } from "../admin/period-checkpoint.ts";
import { assignReviewer } from "../admin/reviewers.ts";
import { setAdmin } from "../admin/rights.ts";
import { id, review, signedIn } from "./procedure.ts";

export const adminProcedures = {
  assignReviewer: signedIn
    .input(review.extend({ reviewerId: id, reviewerWas: id.nullable() }))
    .mutation(({ ctx: { client, viewer }, input }) => assignReviewer(client, viewer, input)),
  setAdmin: signedIn
    .input(z.object({ personId: id, isAdmin: z.boolean(), changesSeen: z.int().min(0) }))
    .mutation(({ ctx: { client, viewer }, input }) => setAdmin(client, viewer, input)),
  openPeriod: signedIn.mutation(({ ctx: { client, viewer } }) => openPeriod(client, viewer)),
  checkpointPeriod: signedIn
    .input(z.object({ periodId: id }))
    .mutation(({ ctx: { client, viewer }, input: { periodId } }) =>
      checkpointPeriod(client, viewer, periodId),
    ),
  closePeriod: signedIn
    .input(z.object({ periodId: id }))
    .mutation(({ ctx: { client, viewer }, input: { periodId } }) =>
      closePeriod(client, viewer, periodId),
    ),
};
