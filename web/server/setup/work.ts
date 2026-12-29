import type { PrismaClient } from "../../generated/client.ts";
import { canAdminEnter } from "../admin/way-in.ts";
import { writePasswordLink } from "../auth/password-link.ts";
import { checkMode, inTransaction, type Store } from "../store/database.ts";
import { writeDecision } from "../store/journal.ts";
import { WORKING } from "../store/people.ts";

/**
Everybody who reads the journal sees the name, and the address is not for them. The card gives the real one.
*/
const FIRST_NAME = "Администратор";

async function addFirstAdmin(store: Store, email: string | undefined): Promise<void> {
  if (email === undefined) {
    throw new Error("FIRST_ADMIN_EMAIL is required: no administrator of the database can sign in");
  }
  // The address may belong to a removed person: they come back as the administrator.
  const before = await store.person.findUnique({
    where: { email },
    select: { id: true, deletedAt: true },
  });
  const person = await store.person.upsert({
    where: { email },
    create: { name: FIRST_NAME, email, isAdmin: true },
    update: { isAdmin: true, isActive: true, deletedAt: null },
  });
  if (before === null || before.deletedAt === null) return;
  // A return outside the trash: the card is gone so nobody restores the person a second time,
  // and the journal tells where the access came from.
  await store.trash.deleteMany({ where: { kind: "person", refId: person.id } });
  await writeDecision(store, {
    actorId: person.id,
    action: "CHANGE_ACCESS",
    targetId: person.id,
  });
}

/**
The first administrator has nobody to ask for a link, so whoever runs the server makes it. The path is
the answer and is written nowhere else.
*/
export function firstAdminLink(client: PrismaClient, email: string | undefined): Promise<string> {
  return inTransaction(client, async (store) => {
    const person =
      email === undefined
        ? null
        : await store.person.findUnique({
            where: { email: email.toLowerCase(), isAdmin: true, ...WORKING },
            select: { id: true },
          });
    if (person === null) {
      throw new Error("FIRST_ADMIN_EMAIL names no working administrator of this database");
    }
    const path = await writePasswordLink(store, person.id);
    await writeDecision(store, {
      actorId: person.id,
      action: "SIGN_IN_LINK",
      targetId: person.id,
    });
    return path;
  });
}

/**
Marks an empty database as a working one and lets the first administrator in.
*/
export async function prepareWork(
  client: PrismaClient,
  email: string | undefined,
  hasCompanySignIn = false,
): Promise<void> {
  if ((await client.installation.count()) === 0) {
    if ((await client.person.count()) > 0) throw new Error("The database has people but no mode");
    await client.installation.create({ data: { mode: "WORK" } });
  }
  await checkMode(client, "WORK");
  // The database takes lower case only, and not every caller comes through the settings.
  await inTransaction(client, async (store) => {
    // An administrator who has no way to sign in cannot let anybody in either: they count as absent.
    if (await canAdminEnter(store, hasCompanySignIn)) return;
    await addFirstAdmin(store, email?.toLowerCase());
  });
}
