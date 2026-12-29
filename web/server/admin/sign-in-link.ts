import type { Viewer } from "../../../src/logic/review/access.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { writePasswordLink } from "../auth/password-link.ts";
import { Refusal, refuseIf } from "../refusal.ts";
import { writeDecision } from "../store/journal.ts";
import { lockAdmins, WORKING } from "../store/people.ts";
import { asAdmin, NOT_ADMIN } from "./work.ts";

/**
A link by which the person names a password: its path is shown once, the journal tells who gave it to whom.
*/
export function createSignInLink(
  client: PrismaClient,
  viewer: Viewer,
  personId: string,
): Promise<string> {
  const actorId = viewer.personId;
  return asAdmin(client, viewer, async (store) => {
    // Such a link opens the account of anybody: the rights are checked once more, under the lock.
    const admins = await lockAdmins(store);
    refuseIf(!admins.includes(actorId), NOT_ADMIN);
    const person = await store.person.findUnique({
      where: { id: personId, ...WORKING },
      select: { email: true },
    });
    if (person === null) throw new Refusal("Такого человека нет среди действующих");
    refuseIf(person.email === null, "Сначала заполните почту человека: по ней он входит");
    const path = await writePasswordLink(store, personId);
    await writeDecision(store, { actorId, action: "SIGN_IN_LINK", targetId: personId });
    return path;
  });
}
