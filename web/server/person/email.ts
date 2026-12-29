import { z } from "zod";

import { NOT_ADMIN } from "../admin/work.ts";
import { refuseIf } from "../refusal.ts";
import type { Store } from "../store/database.ts";
import { lockAdmins } from "../store/people.ts";

/**
The longest address that mail servers take.
*/
const LONGEST = 254;
const addressSchema = z.email().max(LONGEST);

const BROKEN = "Почта написана с ошибкой";
const TAKEN = "Эта почта уже есть у другого человека";
const TAKEN_BY_REMOVED = "Эта почта у человека, которого убрали из матрицы. Сначала верните его";

interface EmailChange {
  readonly actorId: string;
  readonly person: { readonly id: string; readonly email: string | null };
  /**
  Empty takes the address away; absent keeps it as it is.
  */
  readonly typed: string | undefined;
}

/**
Checked as it is typed: a change to lower case may turn a foreign letter into an ordinary one.
*/
function emailIn(typed: string): string | null {
  const email = typed.trim();
  if (email === "") return null;
  refuseIf(!addressSchema.safeParse(email).success, BROKEN);
  return email.toLowerCase();
}

/**
The address the person signs in by from now on. The callers hold the lock of the teams, so two saves
never take one address at once.
*/
export async function newEmailOf(
  store: Store,
  { actorId, person, typed }: EmailChange,
): Promise<string | null> {
  const email = typed === undefined ? person.email : emailIn(typed);
  if (email === person.email) return email;
  // The address decides who enters the account: the rights are checked once more, under the lock.
  const admins = await lockAdmins(store);
  refuseIf(!admins.includes(actorId), NOT_ADMIN);
  if (email === null) return null;
  const owner = await store.person.findUnique({ where: { email }, select: { deletedAt: true } });
  refuseIf(owner !== null, owner?.deletedAt === null ? TAKEN : TAKEN_BY_REMOVED);
  return email;
}
