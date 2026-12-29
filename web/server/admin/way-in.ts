/**
A working base must never be left without an administrator who can sign in: nobody could let people in any
more. The rule stands here alone; whatever takes away the rights, the person or the address goes through it.
*/
import type { SignInNeed } from "../../contract/person.ts";
import type { Prisma } from "../../generated/client.ts";
import { refuseIf } from "../refusal.ts";
import { readSettings } from "../settings.ts";
import type { Store } from "../store/database.ts";
import { WORKING } from "../store/people.ts";

const NOBODY_LEFT =
  "После этого в Матрицу не войдёт ни один администратор. Сначала дайте другому администратору почту и ссылку для входа";

const WITH_EMAIL = { email: { not: null } } as const;

async function hasAdmin(store: Store, where: Prisma.PersonWhereInput): Promise<boolean> {
  return (await store.person.count({ where: { ...where, isAdmin: true, ...WORKING } })) > 0;
}

/**
The start asks less than the rule below: an address is enough, the command of the server makes the link for it.
Through the company the first sign-in is by the address too, the next ones by the number of the person.
*/
export async function canAdminEnter(store: Store, hasCompanySignIn: boolean): Promise<boolean> {
  const ways = [WITH_EMAIL, ...(hasCompanySignIn ? [{ ssoSubject: { not: null } }] : [])];
  return await hasAdmin(store, { OR: ways });
}

/**
Without the company an address opens nothing by itself: it takes a password or a link that still works.
*/
function enterNow(): Prisma.PersonWhereInput {
  if (readSettings().saml !== undefined) {
    return { OR: [WITH_EMAIL, { ssoSubject: { not: null } }] };
  }
  const link = { usedAt: null, expiresAt: { gt: new Date() } };
  return { ...WITH_EMAIL, OR: [{ passwordHash: { not: null } }, { passwordLink: { is: link } }] };
}

async function canEnterNow(store: Store, person: Prisma.PersonWhereInput = {}): Promise<boolean> {
  return await hasAdmin(store, { ...person, ...enterNow() });
}

async function isWorkBase(store: Store): Promise<boolean> {
  return (await store.installation.count({ where: { mode: "WORK" } })) > 0;
}

/**
What one person still needs to sign in, administrator or not. The training base lets everybody in.
*/
export async function signInNeedOf(
  store: Store,
  { id, email }: { readonly id: string; readonly email: string | null },
): Promise<SignInNeed> {
  const isOpen =
    !(await isWorkBase(store)) || (await store.person.count({ where: { id, ...enterNow() } })) > 0;
  if (isOpen) return "none";
  if (readSettings().saml !== undefined) return "email";
  return email === null ? "emailAndLink" : "link";
}

/**
Refuses a change that shuts out the last administrator who can sign in. A person who had no way in before loses
none, so an administrator without a password may still put things right. The caller holds the lock of the
administrators, and the refusal takes the whole transaction back. The training base has its list instead.
*/
export async function keepWayIn(
  store: Store,
  personId: string,
  change: () => Promise<void>,
): Promise<void> {
  const wasAbleToEnter = (await isWorkBase(store)) && (await canEnterNow(store, { id: personId }));
  await change();
  refuseIf(wasAbleToEnter && !(await canEnterNow(store)), NOBODY_LEFT);
}
