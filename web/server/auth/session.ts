import type { Viewer } from "../../../src/logic/review/access.ts";
import type { PrismaClient } from "../../generated/client.ts";
import type { Store } from "../store/database.ts";
import { WORKING } from "../store/people.ts";
import { IN_ASSESSMENT } from "../store/reviews.ts";
import { hashOf, newToken } from "./token.ts";

const HOURS = 12;
const SECONDS_IN_HOUR = 3600;
const MS = 1000;

export const SESSION_SECONDS = HOURS * SECONDS_IN_HOUR;

export interface SignedIn extends Viewer {
  readonly name: string;
  readonly isAssessed: boolean;
  readonly isReviewer: boolean;
}

/**
The part of a sign-in both ways share. The caller holds the transaction.
*/
export async function writeSession(
  store: Store,
  personId: string,
  samlRequestId?: string,
): Promise<string> {
  const key = newToken();
  const expiresAt = new Date(Date.now() + SESSION_SECONDS * MS);
  await store.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await store.session.create({
    data: { tokenHash: hashOf(key), personId, expiresAt, samlRequestId: samlRequestId ?? null },
  });
  await store.auditEvent.create({ data: { actorId: personId, action: "SIGN_IN" } });
  return key;
}

export async function endSessions(store: Store, keys: readonly string[]): Promise<void> {
  const tokenHash = { in: keys.map((key) => hashOf(key)) };
  await store.session.deleteMany({ where: { tokenHash } });
}

/**
Whom a reviewer still checks: the same people as on the screen of the team.
*/
const CHECKED = IN_ASSESSMENT;

/**
Rights are read at every request, so a change by the administrator works at once.
*/
export async function whoIs(
  client: PrismaClient,
  key: string | undefined,
): Promise<SignedIn | null> {
  if (key === undefined) return null;
  const session = await client.session.findUnique({
    where: { tokenHash: hashOf(key), expiresAt: { gt: new Date() }, person: WORKING },
    select: {
      person: {
        select: {
          id: true,
          name: true,
          isAdmin: true,
          role: true,
          manualRole: true,
          _count: { select: { checks: { where: CHECKED } } },
        },
      },
    },
  });
  if (session === null) return null;
  const { id, name, isAdmin, role, manualRole, _count } = session.person;
  return {
    personId: id,
    name,
    isAdmin,
    isAssessed: (manualRole ?? role) !== null,
    isReviewer: _count.checks > 0,
  };
}
