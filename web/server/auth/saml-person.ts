import type { PrismaClient } from "../../generated/client.ts";
import { inTransaction, type Store } from "../store/database.ts";
import { WORKING } from "../store/people.ts";
import { writeSession } from "./session.ts";

export interface ProviderIdentity {
  /**
  The permanent identifier, compared as it is.
  */
  readonly subject: string;
  /**
  Lower case.
  */
  readonly email: string | undefined;
}

/**
Finds a person the administrator has added; nobody is created here.
The email works once: it ties the permanent identifier to a person who has none yet.
The row found is held until the transaction ends.
*/
export async function findPerson(
  store: Store,
  { subject, email }: ProviderIdentity,
): Promise<string | null> {
  const known = await store.person.count({ where: { ssoSubject: subject } });
  if (known === 0 && email !== undefined) {
    // The condition on the empty identifier is checked by the update itself, so a race cannot overwrite it.
    await store.person.updateMany({
      where: { email, ssoSubject: null, ...WORKING },
      data: { ssoSubject: subject },
    });
  }
  const [person] = await store.person.updateManyAndReturn({
    where: { ssoSubject: subject, ...WORKING },
    data: { ssoSubject: subject },
    select: { id: true },
  });
  return person?.id ?? null;
}

/**
Finds the person and begins the session at once: a removal beside it either waits and ends this session, or comes
first and leaves nobody to sign in. Null when nobody is found.
*/
export function signInPerson(
  client: PrismaClient,
  identity: ProviderIdentity,
  requestId: string,
): Promise<string | null> {
  return inTransaction(client, async (store) => {
    const personId = await findPerson(store, identity);
    return personId === null ? null : writeSession(store, personId, requestId);
  });
}
