import "server-only";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { OPENED_HEADER, SIGN_IN_PAGE, withReturn } from "../contract/return-path.ts";
import { SESSION_COOKIE } from "../contract/session-cookie.ts";
import { type SignedIn, whoIs } from "../server/auth/session.ts";
import { database } from "../server/store/database.ts";

export const viewer = cache(async (): Promise<SignedIn | null> => {
  const store = await cookies();
  return whoIs(await database(), store.get(SESSION_COOKIE)?.value);
});

/**
Without a session, or with one that has run out, the person signs in and comes back to the opened page.
*/
export async function requireViewer(): Promise<SignedIn> {
  const signedIn = await viewer();
  if (signedIn !== null) return signedIn;
  const sent = await headers();
  redirect(withReturn(SIGN_IN_PAGE, sent.get(OPENED_HEADER)));
}
