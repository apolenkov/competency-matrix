/**
The one-time link by which a person names their own password.
*/
import { NEW_PASSWORD_PAGE } from "../../contract/sign-in.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { inTransaction, type Store } from "../store/database.ts";
import { WORKING } from "../store/people.ts";
import { forgetWrong } from "./attempts.ts";
import { hashPassword } from "./password.ts";
import { endSessions } from "./session.ts";
import { hashOf, newToken } from "./token.ts";

export interface NewPassword {
  readonly token: string;
  readonly password: string;
  /**
  The sessions of the browser the link is opened in.
  */
  readonly browserKeys: readonly string[];
}

interface LinkOwner {
  readonly email: string | null;
}

const DAYS = 7;
const DAY_MS = 86_400_000;

/**
A person has one link at most, so a new one takes the place of the old. The answer is the only time the token
is seen.
*/
export async function writePasswordLink(store: Store, personId: string): Promise<string> {
  const token = newToken();
  const data = {
    tokenHash: hashOf(token),
    expiresAt: new Date(Date.now() + DAYS * DAY_MS),
    usedAt: null,
  };
  await store.passwordLink.upsert({
    where: { personId },
    create: { personId, ...data },
    update: data,
  });
  return `${NEW_PASSWORD_PAGE}#${token}`;
}

export async function closePasswordLink(store: Store, personId: string): Promise<void> {
  await store.passwordLink.deleteMany({ where: { personId } });
}

function openLink(token: string) {
  return { tokenHash: hashOf(token), usedAt: null, expiresAt: { gt: new Date() } };
}

/**
One "no" for a used, an expired and an unknown link, and for a person who has left.
*/
export async function isLinkOpen(client: PrismaClient, token: string): Promise<boolean> {
  return (await client.passwordLink.count({ where: { ...openLink(token), person: WORKING } })) > 0;
}

/**
Holds the person first and the link after, as a removal does: in the opposite order the two would wait for each
other. The link is looked at again under the lock, so a used one opens nothing.
*/
async function useLink(store: Store, token: string): Promise<string | null> {
  const where = openLink(token);
  const link = await store.passwordLink.findFirst({ where, select: { personId: true } });
  if (link === null) return null;
  const { personId } = link;
  const person = await store.person.updateMany({
    where: { id: personId, ...WORKING },
    data: { isActive: true },
  });
  if (person.count === 0) return null;
  const { count } = await store.passwordLink.updateMany({
    where: { ...where, personId },
    data: { usedAt: new Date() },
  });
  return count === 0 ? null : personId;
}

/**
Of two requests at once one takes the link. Whoever knew the old password is signed out everywhere, and the
wrong passwords typed before no longer keep the person out. The browser may still be signed in as somebody else,
and "sign in" would open their pages: that one session ends too, the same person stays signed in elsewhere.
*/
async function takeLink(
  store: Store,
  { token, browserKeys }: NewPassword,
  passwordHash: string,
): Promise<LinkOwner | null> {
  const id = await useLink(store, token);
  if (id === null) return null;
  const person = await store.person.update({
    where: { id },
    data: { passwordHash },
    select: { email: true },
  });
  await store.session.deleteMany({ where: { personId: id } });
  if (person.email !== null) await forgetWrong(store, person.email);
  await endSessions(store, browserKeys);
  return person;
}

/**
Everything or nothing: after a failure the link still works, so the person simply tries again. Null for a dead link.
*/
export async function setPassword(
  client: PrismaClient,
  wanted: NewPassword,
): Promise<LinkOwner | null> {
  if (!(await isLinkOpen(client, wanted.token))) return null;
  const passwordHash = await hashPassword(wanted.password);
  return inTransaction(client, (store) => takeLink(store, wanted, passwordHash));
}
