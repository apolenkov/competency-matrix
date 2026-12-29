import { initTRPC, TRPCError } from "@trpc/server";
import { z } from "zod";

import type { PrismaClient } from "../../generated/client.ts";
import type { SignedIn } from "../auth/session.ts";
import { Refusal } from "../refusal.ts";

interface ApiContext {
  readonly client: PrismaClient;
  readonly viewer: SignedIn | null;
  /**
  The person the page of the request was opened for.
  */
  readonly pageOwner: string | null;
}

const HIDDEN_CAUSE = "Не получилось. Попробуйте ещё раз";

/**
Only a refusal explains itself; any other error may carry values from the database.
*/
export const api = initTRPC.context<ApiContext>().create({
  errorFormatter: ({ shape, error }) => ({
    code: shape.code,
    message: error.cause instanceof Refusal ? error.cause.message : HIDDEN_CAUSE,
    data: { code: shape.data.code, httpStatus: shape.data.httpStatus },
  }),
});

export const signedIn = api.procedure.use(async ({ ctx, next }) => {
  // A page left open under one sign-in must not read or write under another one.
  if (ctx.viewer === null || ctx.pageOwner === null || ctx.viewer.personId !== ctx.pageOwner)
    throw new TRPCError({ code: "UNAUTHORIZED" });
  const result = await next({ ctx: { client: ctx.client, viewer: ctx.viewer } });
  if (!result.ok && result.error.cause instanceof Refusal) {
    throw new TRPCError({ code: "FORBIDDEN", cause: result.error.cause });
  }
  return result;
});

const LONGEST_TEXT = 2000;
const HIGHEST_MARK = 3;

export const id = z.string().min(1);
export const text = z.string().trim().max(LONGEST_TEXT);
export const mark = z.int().min(0).max(HIGHEST_MARK);
export const review = z.object({ reviewId: id });

/**
One mark of a skill on the sheet: the value, the note of the author, the word "cannot rate".
*/
export const rating = z.object({
  skillId: id,
  value: mark.nullable().optional(),
  note: text.optional(),
  cannotRate: z.boolean().optional(),
});
