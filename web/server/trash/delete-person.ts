/**
A removed person waits thirty days in the trash. The one who deletes never removes their own
card, nobody may take away the last administrator who is still working, and the tech lead of a
team is removed only after another lead is named.
*/
import type { Viewer } from "../../../src/logic/review/access.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { writeRights } from "../admin/rights.ts";
import { keepWayIn } from "../admin/way-in.ts";
import { asAdmin, NOT_ADMIN } from "../admin/work.ts";
import { closePasswordLink } from "../auth/password-link.ts";
import { Refusal, refuseIf } from "../refusal.ts";
import type { Store } from "../store/database.ts";
import { writeDecision } from "../store/journal.ts";
import { isAdminPerson, lockAdmins } from "../store/people.ts";
import { lockCurrentReviews } from "../store/reviews.ts";
import { lockTeams } from "../store/teams.ts";
import { addTrash } from "../store/trash.ts";

const NO_PERSON = "Такого человека нет среди действующих";
const NO_SELF = "Себя удалить нельзя";
const LAST_ADMIN = "Нельзя удалить последнего действующего администратора";
const NOT_LEAD = "Сначала смените лида";

interface Target {
  readonly id: string;
  readonly name: string;
  readonly teamId: string | null;
  readonly leadOf: readonly string[];
}

async function targetOf(store: Store, personId: string): Promise<Target> {
  const row = await store.person.findUnique({
    where: { id: personId },
    select: {
      id: true,
      name: true,
      isActive: true,
      deletedAt: true,
      teamId: true,
      leads: { where: { deletedAt: null }, select: { id: true } },
    },
  });
  if (row?.deletedAt !== null || !row.isActive) throw new Refusal(NO_PERSON);
  return {
    id: row.id,
    name: row.name,
    teamId: row.teamId,
    leadOf: row.leads.map(({ id }) => id),
  };
}

/**
The same lock as the change of the rights takes: of two administrators who remove each other one stays.
*/
async function refuseLastAdmin(store: Store, actorId: string, target: Target): Promise<void> {
  const admins = await lockAdmins(store);
  refuseIf(admins.length === 1 && admins.includes(target.id), LAST_ADMIN);
  // The rights of the actor may be gone by now: somebody else has taken them while this request waited.
  refuseIf(!admins.includes(actorId), NOT_ADMIN);
}

/**
Ends the rights of an administrator with a line in the journal, the open sessions and the sign-in link.
*/
export async function endAccess(store: Store, actorId: string, personId: string): Promise<void> {
  if (await isAdminPerson(store, personId)) {
    await writeRights(store, { actorId, personId, isAdmin: false });
  }
  await store.session.deleteMany({ where: { personId } });
  await closePasswordLink(store, personId);
}

/**
The person leaves the matrix: out of the team and out of the tech lead work, a card in the
trash for thirty days. The card remembers where they stood, the way the team card does.
Self is never removed, the last working administrator stays, and a team first gets another lead.
The rights of an administrator, the open sessions and the sign-in link end here: after a return they are given anew.
*/
export function deletePerson(
  client: PrismaClient,
  viewer: Viewer,
  personId: string,
): Promise<void> {
  const actorId = viewer.personId;
  return asAdmin(client, viewer, async (store) => {
    refuseIf(personId === actorId, NO_SELF);
    await lockTeams(store);
    await lockCurrentReviews(store);
    const target = await targetOf(store, personId);
    await refuseLastAdmin(store, actorId, target);
    refuseIf(target.leadOf.length > 0, NOT_LEAD);
    await keepWayIn(store, personId, async () => {
      const gone = { deletedAt: new Date(), teamId: null };
      await store.person.update({ where: { id: personId }, data: gone });
    });
    await endAccess(store, actorId, personId);
    const data = { teamId: target.teamId };
    await addTrash(store, { kind: "person", refId: personId, name: target.name, data, actorId });
    await writeDecision(store, {
      actorId,
      action: "DELETE_ENTRY",
      subject: `человек «${target.name}»`,
    });
  });
}
