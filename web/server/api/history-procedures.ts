import { z } from "zod";

import { compareOwn, fillPrevious, restoreOwn, saveOwn } from "../review/live-sheet.ts";
import { id, rating, review, signedIn } from "./procedure.ts";

const MOST_SKILLS = 300;
const LONGEST_NOTE = 2000;
const version = review.extend({ expected: id });
const requestId = z.uuid();
const selection = version.extend({ revisionId: id });
const edit = rating.extend({ note: z.string().max(LONGEST_NOTE).optional() });
const ratings = z.array(edit).min(1).max(MOST_SKILLS);

export const historyProcedures = {
  saveOwn: signedIn
    .input(version.extend({ ratings, requestId }))
    .mutation(({ ctx: { client, viewer }, input }) => saveOwn(client, { ...input, viewer }, input)),
  fillPrevious: signedIn
    .input(version.extend({ requestId }))
    .mutation(({ ctx: { client, viewer }, input }) =>
      fillPrevious(client, { ...input, viewer }, input.requestId),
    ),
  // The comparison is read-only, but the app accepts procedure calls only over POST.
  compareOwn: signedIn
    .input(selection)
    .mutation(({ ctx: { client, viewer }, input }) => compareOwn(client, { ...input, viewer })),
  restoreOwn: signedIn
    .input(selection.extend({ requestId, confirmed: z.literal(true) }))
    .mutation(({ ctx: { client, viewer }, input }) =>
      restoreOwn(client, { ...input, viewer }, input.requestId),
    ),
};
