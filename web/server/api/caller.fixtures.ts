import { required } from "../../../src/logic/required.ts";
import type { DictionaryKind } from "../../contract/dictionaries.ts";
import type { PrismaClient } from "../../generated/client.ts";
import type { SignedIn } from "../auth/session.ts";
import { appRouter } from "./router.ts";

/**
Calls of a page opened by the person who is signed in.
*/
export function callerOf(
  client: PrismaClient,
  viewer: SignedIn | null,
): ReturnType<typeof appRouter.createCaller> {
  return appRouter.createCaller({ client, viewer, pageOwner: viewer?.personId ?? null });
}

export type Api = ReturnType<typeof callerOf>;

/**
The id of the value of a reference book with this name, as the screen gets it.
*/
export async function idOf(api: Api, kind: DictionaryKind, name: string): Promise<string> {
  const books = await api.dictionaries();
  return required(books[kind].find((row) => row.name === name)?.id);
}
