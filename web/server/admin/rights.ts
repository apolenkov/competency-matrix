import type { Viewer } from "../../../src/logic/review/access.ts";
import type { AdminRights } from "../../contract/person.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { refuseIf } from "../refusal.ts";
import type { Store } from "../store/database.ts";
import { writeDecision } from "../store/journal.ts";
import { isActivePerson, isAdminPerson, lockAdmins, writeAdmin } from "../store/people.ts";
import { keepWayIn, signInNeedOf } from "./way-in.ts";
import { asAdmin, NOT_ADMIN } from "./work.ts";

const STALE_RIGHTS = "Права уже изменил другой администратор. Обновите карточку";

interface RightsChange {
  readonly personId: string;
  readonly isAdmin: boolean;
  /**
  The count of changes the card showed when the choice was made.
  */
  readonly changesSeen: number;
}

/**
The journal is never cut, so the count only grows. The time of a line would not do: it is the start of the
transaction, and the one that has waited for the lock starts earlier than it writes.
*/
function changesOf(store: Store, personId: string): Promise<number> {
  return store.auditEvent.count({ where: { action: "CHANGE_ACCESS", targetId: personId } });
}

/**
The rights as the card of the person shows them to another administrator.
*/
export async function rightsOf(
  store: Store,
  person: { readonly id: string; readonly isAdmin: boolean; readonly email: string | null },
): Promise<AdminRights> {
  return {
    isAdmin: person.isAdmin,
    changes: await changesOf(store, person.id),
    signInNeed: await signInNeedOf(store, person),
  };
}

/**
The rights and the line of the journal about them go together. The caller holds the lock of the administrators.
*/
export async function writeRights(
  store: Store,
  { actorId, personId, isAdmin }: { actorId: string; personId: string; isAdmin: boolean },
): Promise<void> {
  await writeAdmin(store, personId, isAdmin);
  const [was, now] = isAdmin ? ["нет", "да"] : ["да", "нет"];
  const subject = `права администратора «${was}» → «${now}»`;
  await writeDecision(store, { actorId, action: "CHANGE_ACCESS", targetId: personId, subject });
}

/**
Gives or takes the rights of an administrator. Nobody changes their own, and two changes go one after another,
so one administrator always stays, and one who can sign in. The same press repeated after a lost reply changes
nothing, and a press made over an older state of the rights does not undo a later decision.
*/
export function setAdmin(
  client: PrismaClient,
  viewer: Viewer,
  { personId, isAdmin, changesSeen }: RightsChange,
): Promise<void> {
  return asAdmin(client, viewer, async (store) => {
    const admins = await lockAdmins(store);
    // The rights may be gone by now: somebody else has taken them while this request waited.
    refuseIf(!admins.includes(viewer.personId), NOT_ADMIN);
    refuseIf(personId === viewer.personId, "Свои права администратора изменить нельзя");
    refuseIf(!(await isActivePerson(store, personId)), "Такого человека нет среди действующих");
    if ((await isAdminPerson(store, personId)) === isAdmin) return;
    refuseIf((await changesOf(store, personId)) !== changesSeen, STALE_RIGHTS);
    const actorId = viewer.personId;
    await keepWayIn(store, personId, () => writeRights(store, { actorId, personId, isAdmin }));
  });
}
