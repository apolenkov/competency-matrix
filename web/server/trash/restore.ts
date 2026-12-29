import { z } from "zod";

/**
Bringing back what the screens of this wave restore themselves: a team with its people and a
person with the team they left. The other kinds go to the administrator side untouched, the way
the old placeholder page did.
*/
import type { Viewer } from "../../../src/logic/review/access.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { restoreEntry } from "../admin/restore.ts";
import { keepOwnLead } from "../admin/reviewers.ts";
import { asAdmin } from "../admin/work.ts";
import { Refusal, refuseIf } from "../refusal.ts";
import type { Store } from "../store/database.ts";
import { writeDecision } from "../store/journal.ts";
import { countOtherLed, lockTeams } from "../store/teams.ts";
import { findTrash, removeTrash, type StoredTrash } from "../store/trash.ts";
import { endAccess } from "./delete-person.ts";

const GONE = "Этого уже нет в удалённых";
const BACK = "Это уже вернулось";
const NOT_THERE = "Вернуть это пока нельзя";

const teamPayload = z.object({
  schemaVersion: z.literal(1),
  leadId: z.string().min(1).nullable(),
  memberIds: z.array(z.string().min(1)),
});
const personPayload = z.object({
  schemaVersion: z.literal(1),
  teamId: z.string().min(1).nullable(),
});

/**
The tech lead comes back only when nothing holds them elsewhere: a removed one, one who stands in another team
or leads another one leaves the team without a lead, to be named on its screen.
*/
async function leadToReturn(store: Store, leadId: string | null): Promise<string | null> {
  if (leadId === null) return null;
  const where = { id: leadId, isActive: true, deletedAt: null, teamId: null };
  const isFree = (await store.person.count({ where })) > 0;
  return isFree && (await countOtherLed(store, [leadId])) === 0 ? leadId : null;
}

/**
People come back to the team they left with it; those the administrator moved since stay moved. The tech lead
stands in the team they lead.
*/
async function restoreTeam(store: Store, entry: StoredTrash): Promise<void> {
  await lockTeams(store);
  const team = await store.team.findUnique({ where: { id: entry.refId } });
  if (team === null) throw new Refusal(NOT_THERE);
  if (team.deletedAt === null) throw new Refusal(BACK);
  const parsed = teamPayload.safeParse(entry.data);
  if (!parsed.success) throw new Refusal(NOT_THERE);
  const { memberIds } = parsed.data;
  const twins = await store.team.count({ where: { name: team.name, deletedAt: null } });
  refuseIf(
    twins > 0,
    `Команда «${team.name}» уже есть. Переименуйте её и верните удалённую ещё раз`,
  );
  const leadId = await leadToReturn(store, team.leadId);
  await store.team.update({ where: { id: entry.refId }, data: { deletedAt: null, leadId } });
  await store.person.updateMany({
    where: {
      id: { in: [...memberIds, ...(leadId === null ? [] : [leadId])] },
      teamId: null,
      deletedAt: null,
    },
    data: { teamId: entry.refId },
  });
}

const isGone = (value: { readonly deletedAt: Date | null } | null): boolean =>
  value !== null && value.deletedAt !== null;

/**
A team removed meanwhile takes nobody back: the person returns without one.
*/
async function returnToTeam(store: Store, personId: string, teamId: string | null): Promise<void> {
  const isAlive =
    teamId !== null && (await store.team.count({ where: { id: teamId, deletedAt: null } })) > 0;
  if (!isAlive) return;
  await store.person.updateMany({ where: { id: personId, teamId: null }, data: { teamId } });
}

/**
The person comes back where they stood: into their team if it still lives. A job title or a grade deleted
meanwhile does not come back with them. The removal ends the access, but a card removed by an earlier version
still holds it, so it ends here.
*/
async function restorePerson(store: Store, actorId: string, entry: StoredTrash): Promise<void> {
  await lockTeams(store);
  const gone = { select: { deletedAt: true } } as const;
  const person = await store.person.findUnique({
    where: { id: entry.refId },
    select: { deletedAt: true, jobTitle: gone, grade: gone },
  });
  if (person === null) throw new Refusal(NOT_THERE);
  if (person.deletedAt === null) throw new Refusal(BACK);
  const parsed = personPayload.safeParse(entry.data);
  if (!parsed.success) throw new Refusal(NOT_THERE);
  const { teamId } = parsed.data;
  await endAccess(store, actorId, entry.refId);
  const { jobTitle, grade } = person;
  await store.person.update({
    where: { id: entry.refId },
    data: {
      deletedAt: null,
      ...(isGone(jobTitle) && { jobTitleId: null }),
      ...(isGone(grade) && { gradeId: null }),
    },
  });
  await returnToTeam(store, entry.refId, teamId);
}

/**
One door for every kind of the trash: teams and people here, the rest as the administrator
side returns them. The kind is read outside the work so that the delegation never opens a
transaction inside a transaction. The journal line names the card the same way for all of them.
*/
export async function restoreTrash(
  client: PrismaClient,
  viewer: Viewer,
  trashId: string,
): Promise<void> {
  const actorId = viewer.personId;
  const kind = await asAdmin(client, viewer, async (store) => {
    const entry = await findTrash(store, trashId);
    return entry?.kind;
  });
  if (kind === undefined) throw new Refusal(GONE);
  if (kind !== "team" && kind !== "person") return restoreEntry(client, viewer, trashId);
  return asAdmin(client, viewer, async (store) => {
    const entry = await findTrash(store, trashId);
    if (entry === null) throw new Refusal(GONE);
    if (entry.kind === "team") await keepOwnLead(store, actorId, () => restoreTeam(store, entry));
    else await restorePerson(store, actorId, entry);
    await removeTrash(store, entry.id);
    await writeDecision(store, {
      actorId,
      action: "RESTORE_ENTRY",
      subject: `«${entry.name}»`,
    });
  });
}
