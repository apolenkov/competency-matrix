import { z } from "zod";

import type { SignInRefusal } from "../../contract/sign-in.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { inTransaction } from "../store/database.ts";
import { WORKING } from "../store/people.ts";
import { type Attempt, forgetWrong, giveBackTry, takeTry } from "./attempts.ts";
import { isPasswordOf } from "./password.ts";
import { writeSession } from "./session.ts";

export interface PasswordAttempt extends Attempt {
  readonly password: string;
}

export type PasswordOutcome = { readonly key: string } | { readonly problem: SignInRefusal };

interface Found {
  readonly id: string;
  readonly passwordHash: string | null;
}

interface Taken {
  readonly email: string;
  readonly tryId: string;
}

/**
Only an address of the mail is asked of the database: it refuses some signs with an error.
*/
async function findWorking(client: PrismaClient, email: string): Promise<Found | null> {
  if (!z.email().safeParse(email).success) return null;
  return client.person.findUnique({
    where: { email, ...WORKING },
    select: { id: true, passwordHash: true },
  });
}

/**
The password may be changed, or the person removed, while it was being checked: the row is locked and read
once more, and only then the session begins.
*/
function openSession(
  client: PrismaClient,
  { email, tryId }: Taken,
  found: Found,
): Promise<string | null> {
  const { id, passwordHash } = found;
  return inTransaction(client, async (store) => {
    const where = { id, passwordHash, ...WORKING };
    const { count } = await store.person.updateMany({ where, data: { passwordHash } });
    if (count === 0) return null;
    await forgetWrong(store, email);
    await giveBackTry(store, tryId);
    return writeSession(store, id);
  });
}

/**
An unknown address, a removed person, a person without a password and a wrong password get one answer after
the same work.
*/
export async function signInWithPassword(
  client: PrismaClient,
  { email: typed, password, address }: PasswordAttempt,
): Promise<PasswordOutcome> {
  const email = typed.trim().toLowerCase();
  const tryId = await takeTry(client, { email, address });
  if (tryId === null) return { problem: "locked" };
  const found = await findWorking(client, email);
  const isRight = await isPasswordOf(password, found?.passwordHash ?? null);
  const key = found !== null && isRight ? await openSession(client, { email, tryId }, found) : null;
  return key === null ? { problem: "wrong" } : { key };
}
