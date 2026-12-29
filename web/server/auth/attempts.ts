/**
The limits of guessing. An attempt is counted before the password is checked and under a lock of the
database, so requests sent at once cannot slip past the limit. The database keeps hashes only: a mistyped
address may be a real one of somebody else.
*/
import type { PrismaClient } from "../../generated/client.ts";
import { inTransaction, type Store } from "../store/database.ts";
import { hashOf } from "./token.ts";

const MOST_WRONG = 5;
const MOST_FROM_ADDRESS = 30;
const MINUTES = 15;
const MS_IN_MINUTE = 60_000;
const PAUSE_MS = MINUTES * MS_IN_MINUTE;
/**
Wrong passwords in a row are remembered for a day, longer than any pause.
*/
const KEPT_MS = 86_400_000;

/**
Two kinds of locks, always taken in this order, so two sign-ins never wait for each other.
*/
const ADDRESS_LOCK = 1;
const EMAIL_LOCK = 2;

export interface Attempt {
  /**
  As it is looked for: trimmed, in lower case.
  */
  readonly email: string;
  /**
  Where the request comes from.
  */
  readonly address: string;
}

function before(now: Date, ms: number): Date {
  return new Date(now.getTime() - ms);
}

async function lock(store: Store, kind: number, key: string): Promise<void> {
  await store.$executeRaw`SELECT pg_advisory_xact_lock(${kind}::int, hashtext(${key}))`;
}

/**
The number of the place this attempt has taken, or null when there is none left.
*/
async function takeAddress(store: Store, addressHash: string): Promise<string | null> {
  await lock(store, ADDRESS_LOCK, addressHash);
  // One clock writes and compares: that of the database may stand in another time zone.
  const now = new Date();
  const recent = { addressHash, at: { gt: before(now, PAUSE_MS) } };
  const count = await store.signInTry.count({ where: recent });
  if (count >= MOST_FROM_ADDRESS) return null;
  const { id } = await store.signInTry.create({ data: { addressHash, at: now } });
  return id;
}

/**
Every attempt is wrong until the password proves it right: the fifth in a row closes the address of the mail
at once, and a right password opens it again.
*/
async function didTakeEmail(store: Store, emailHash: string): Promise<boolean> {
  await lock(store, EMAIL_LOCK, emailHash);
  const last = await store.signInFailure.findUnique({ where: { emailHash } });
  const now = new Date();
  const lockedUntil = last?.lockedUntil ?? null;
  if (lockedUntil !== null && lockedUntil > now) return false;
  // A pause that is over begins the count anew.
  const count = (lockedUntil === null ? (last?.count ?? 0) : 0) + 1;
  const data = {
    count,
    changedAt: now,
    lockedUntil: count >= MOST_WRONG ? new Date(now.getTime() + PAUSE_MS) : null,
  };
  await store.signInFailure.upsert({
    where: { emailHash },
    create: { emailHash, ...data },
    update: data,
  });
  return true;
}

/**
The number of this attempt when it may go on to the password, null when it may not. The attempt keeps its place at
the network address until the password proves right.
*/
export async function takeTry(
  client: PrismaClient,
  { email, address }: Attempt,
): Promise<string | null> {
  const now = new Date();
  await client.signInTry.deleteMany({ where: { at: { lt: before(now, PAUSE_MS) } } });
  await client.signInFailure.deleteMany({ where: { changedAt: { lt: before(now, KEPT_MS) } } });
  return inTransaction(client, async (store) => {
    const tryId = await takeAddress(store, hashOf(address));
    if (tryId === null) return null;
    return (await didTakeEmail(store, hashOf(email))) ? tryId : null;
  });
}

/**
A whole office may stand behind one address, so a right password gives back its own place. The wrong ones keep
theirs: a valid account does not clear the guesses made beside it.
*/
export async function giveBackTry(store: Store, tryId: string): Promise<void> {
  await store.signInTry.deleteMany({ where: { id: tryId } });
}

export async function forgetWrong(store: Store, email: string): Promise<void> {
  await store.signInFailure.deleteMany({ where: { emailHash: hashOf(email) } });
}
