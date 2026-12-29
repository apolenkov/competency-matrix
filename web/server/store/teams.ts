import type { Store } from "./database.ts";
import { lockPeriods } from "./periods.ts";

export interface StoredTeam {
  readonly id: string;
  readonly name: string;
  readonly leadId: string | null;
  readonly memberIds: readonly string[];
}

export interface TeamData {
  readonly name: string;
  readonly leadId: string | null;
}

/**
Teams change one at a time: each change starts from what the previous one has written.
*/
export async function lockTeams(store: Store): Promise<void> {
  await lockPeriods(store);
  await lockTeamRows(store);
}

/**
Called after locking the period and, for a person card, the catalogue.
*/
export async function lockTeamRows(store: Store): Promise<void> {
  await store.$executeRaw`LOCK TABLE "Team" IN SHARE ROW EXCLUSIVE MODE`;
}

export async function readTeams(store: Store): Promise<StoredTeam[]> {
  const rows = await store.team.findMany({
    where: { deletedAt: null },
    include: {
      members: { where: { deletedAt: null }, select: { id: true }, orderBy: { id: "asc" } },
    },
    orderBy: { name: "asc" },
  });
  return rows.map(({ id, name, leadId, members }) => ({
    id,
    name,
    leadId,
    memberIds: members.map((member) => member.id),
  }));
}

export interface StoredPersonCard {
  readonly id: string;
  readonly name: string;
  readonly isFemale: boolean;
  /**
  The role the next period would open with: the one the administrator has named, or the own one.
  */
  readonly role: string | null;
  readonly jobTitle: string | null;
  readonly grade: string | null;
  readonly teamId: string | null;
  readonly isActive: boolean;
}

/**
People nobody has deleted: each with their team and the names a screen shows, in the order of names.
*/
export async function peopleCards(store: Store): Promise<StoredPersonCard[]> {
  const rows = await store.person.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      name: true,
      isFemale: true,
      role: true,
      manualRole: true,
      isActive: true,
      teamId: true,
      jobTitle: { select: { name: true } },
      grade: { select: { name: true } },
    },
    orderBy: { name: "asc" },
  });
  return rows.map(
    ({ id, name, isFemale, role, manualRole, isActive, teamId, jobTitle, grade }) => ({
      id,
      name,
      isFemale,
      role: manualRole ?? role,
      jobTitle: jobTitle?.name ?? null,
      grade: grade?.name ?? null,
      teamId,
      isActive,
    }),
  );
}

/**
An empty id names no team: read with it, Prisma would drop the condition and answer another team.
*/
function isBlankId(teamId: string): boolean {
  return teamId.trim() === "";
}

/**
A team nobody has deleted, with the people still standing in it; null when there is no such team.
*/
export async function liveTeam(store: Store, teamId: string): Promise<StoredTeam | null> {
  if (isBlankId(teamId)) return null;
  const row = await store.team.findFirst({
    where: { id: teamId, deletedAt: null },
    include: {
      members: { where: { deletedAt: null }, select: { id: true }, orderBy: { id: "asc" } },
    },
  });
  return row === null
    ? null
    : {
        id: row.id,
        name: row.name,
        leadId: row.leadId,
        memberIds: row.members.map(({ id }) => id),
      };
}

/**
A deleted team lets its people go: everyone stays without a team.
*/
export async function detachTeam(store: Store, teamId: string): Promise<void> {
  await store.person.updateMany({ where: { teamId }, data: { teamId: null } });
}

export async function setTeamDeleted(store: Store, teamId: string, at: Date): Promise<void> {
  await store.team.update({ where: { id: teamId }, data: { deletedAt: at } });
}

/**
Who checked each of these people by default until now: the tech lead of their team.
*/
export async function teamLeadsOf(
  store: Store,
  personIds: readonly string[],
): Promise<ReadonlyMap<string, string | null>> {
  const rows = await store.person.findMany({
    where: { id: { in: [...personIds] } },
    select: { id: true, team: { select: { leadId: true } } },
  });
  return new Map(rows.map(({ id, team }) => [id, team?.leadId ?? null]));
}

export type TeamPlaces = ReadonlyMap<string, { readonly id: string; readonly name: string } | null>;

/**
Which team each of these people stands in, and with them everybody of the named team.
*/
export async function teamPlaces(
  store: Store,
  personIds: readonly string[],
  teamId?: string,
): Promise<TeamPlaces> {
  const rows = await store.person.findMany({
    where: { OR: [{ id: { in: [...personIds] } }, ...(teamId === undefined ? [] : [{ teamId }])] },
    select: { id: true, team: { select: { id: true, name: true } } },
    orderBy: { name: "asc" },
  });
  return new Map(rows.map(({ id, team }) => [id, team]));
}

export interface Standing {
  readonly isActive: boolean;
  readonly team: { readonly id: string; readonly name: string } | null;
  /**
  The person leads a team nobody has deleted.
  */
  readonly isLead: boolean;
}

/**
Where a person nobody has deleted stands; null when there is no such person.
*/
export async function standingOf(store: Store, personId: string): Promise<Standing | null> {
  const row = await store.person.findUnique({
    where: { id: personId, deletedAt: null },
    select: {
      isActive: true,
      team: { select: { id: true, name: true } },
      leads: { where: { deletedAt: null }, select: { id: true } },
    },
  });
  if (row === null) return null;
  const { isActive, team, leads } = row;
  return { isActive, team, isLead: leads.length > 0 };
}

export async function writePersonTeam(
  store: Store,
  personId: string,
  teamId: string | null,
): Promise<void> {
  await store.person.update({ where: { id: personId }, data: { teamId } });
}

export async function isTeamNameTaken(
  store: Store,
  name: string,
  teamId: string | undefined,
): Promise<boolean> {
  const where = { name, deletedAt: null };
  const found = await store.team.findFirst({ where, select: { id: true } });
  return found !== null && found.id !== teamId;
}

/**
Writes the team and returns its id; without an id the team is new.
*/
export async function writeTeam(
  store: Store,
  teamId: string | undefined,
  data: TeamData,
): Promise<string> {
  if (teamId === undefined) {
    const created = await store.team.create({ data, select: { id: true } });
    return created.id;
  }
  await store.team.update({ where: { id: teamId }, data });
  return teamId;
}

/**
How many live teams, the named one aside, are led by any of these people.
*/
export async function countOtherLed(
  store: Store,
  personIds: readonly string[],
  teamId?: string,
): Promise<number> {
  const other = teamId === undefined ? {} : { id: { not: teamId } };
  return store.team.count({ where: { deletedAt: null, leadId: { in: [...personIds] }, ...other } });
}

export async function writeMembers(
  store: Store,
  teamId: string,
  memberIds: readonly string[],
): Promise<void> {
  await store.person.updateMany({
    where: { teamId, id: { notIn: [...memberIds] } },
    data: { teamId: null },
  });
  await store.person.updateMany({ where: { id: { in: [...memberIds] } }, data: { teamId } });
}
