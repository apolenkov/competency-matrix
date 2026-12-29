/**
Teams: a name, a tech lead and people. The tech lead of a team checks its people unless somebody else is named.
*/
import type { Viewer } from "../../../src/logic/review/access.ts";
import type { ShownState } from "../../contract/person.ts";
import type { PersonChoice, TeamListRow, TeamsOverview, TeamView } from "../../contract/teams.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { refuseIf } from "../refusal.ts";
import { NOT_STARTED, readShownState, shownRole } from "../review/shown-state.ts";
import type { Store } from "../store/database.ts";
import { writeDecision } from "../store/journal.ts";
import { activePeople, namesOf } from "../store/people.ts";
import { currentReviews, lockCurrentReviews, type OpenedReview } from "../store/reviews.ts";
import {
  countOtherLed,
  detachTeam,
  isTeamNameTaken,
  liveTeam,
  lockTeams,
  peopleCards,
  readTeams,
  setTeamDeleted,
  type StoredPersonCard,
  type StoredTeam,
  teamLeadsOf,
  teamPlaces,
  writeMembers,
  writeTeam,
} from "../store/teams.ts";
import { addTrash } from "../store/trash.ts";
import { followLead, isClosedToOwnTeam, keepOwnLead } from "./reviewers.ts";
import { noteMoves, noteTeam } from "./team-journal.ts";
import { asAdmin } from "./work.ts";

export interface TeamInput {
  /**
  Absent for a new team.
  */
  readonly teamId?: string | undefined;
  readonly previousMembers?: readonly string[] | undefined;
  readonly name: string;
  readonly leadId: string | null;
  readonly memberIds: readonly string[];
}

async function refuseWrong(
  store: Store,
  { teamId, name, leadId, memberIds, previousMembers }: TeamInput,
): Promise<void> {
  refuseIf(name === "", "Назовите команду");
  if (teamId !== undefined) {
    const current = await liveTeamOf(store, teamId);
    const expected = new Set(previousMembers);
    const isMatches =
      previousMembers !== undefined &&
      expected.size === current.memberIds.length &&
      current.memberIds.every((id) => expected.has(id));
    refuseIf(!isMatches, "Состав команды изменился, обновите страницу");
  }
  refuseIf(await isTeamNameTaken(store, name, teamId), "Команда с таким названием уже есть");
  const people = await activePeople(store);
  const working = new Set(people.map(({ id }) => id));
  const named = [...memberIds, ...(leadId === null ? [] : [leadId])];
  refuseIf(
    named.some((id) => !working.has(id)),
    "Такого человека нет среди действующих",
  );
}

/**
The tech lead stands in the team they lead, named among its people or not.
*/
function standingIn({ leadId, memberIds }: TeamInput): readonly string[] {
  return [...new Set([...(leadId === null ? [] : [leadId]), ...memberIds])];
}

/**
Writes the team and moves the open reviews after it. The tech lead always stands in the team they lead, and
nobody is taken away from another team they lead.
*/
async function applyTeam(store: Store, actorId: string, team: TeamInput): Promise<void> {
  const { teamId, name, leadId } = team;
  const memberIds = standingIn(team);
  refuseIf(
    (await countOtherLed(store, memberIds, teamId)) > 0,
    "Этот человек ведёт другую команду: сначала смените в ней лида",
  );
  const previous = new Set(teamId === undefined ? [] : team.previousMembers);
  const before = await teamLeadsOf(store, memberIds);
  const id = await writeTeam(store, teamId, { name, leadId });
  await writeMembers(store, id, memberIds);
  for (const personId of memberIds) {
    const fromLead = before.get(personId) ?? null;
    const change = await followLead(store, {
      actorId,
      personId,
      fromLead,
      toLead: leadId,
      isTransfer: !previous.has(personId),
    });
    if (change)
      await writeDecision(store, {
        actorId,
        action: "CHANGE_REVIEWER",
        targetId: personId,
        ...change,
      });
  }
}

export function saveTeam(client: PrismaClient, viewer: Viewer, input: TeamInput): Promise<void> {
  const team = { ...input, name: input.name.trim() };
  const actorId = viewer.personId;
  return asAdmin(client, viewer, async (store) => {
    await lockTeams(store);
    await lockCurrentReviews(store);
    await refuseWrong(store, team);
    const before = team.teamId === undefined ? null : await liveTeam(store, team.teamId);
    const places = await teamPlaces(store, standingIn(team), team.teamId);
    await keepOwnLead(store, actorId, () => applyTeam(store, actorId, team));
    await noteTeam(store, actorId, { before, after: team });
    await noteMoves(store, actorId, places);
  });
}

type Member = TeamView["members"][number];

/**
What one person brings to the people table of the team.
*/
function memberRow(card: StoredPersonCard, leadId: string | null, state: ShownState): Member {
  const { id, name, isFemale, role, jobTitle, grade } = card;
  return { personId: id, name, jobTitle, grade, role, isFemale, ...state, isLead: id === leadId };
}

/**
How far each assessed person has come in the open period; a person without a review has not started.
*/
async function statesOf(
  store: Store,
  viewer: Viewer,
  reviews: readonly OpenedReview[],
): Promise<ReadonlyMap<string, ShownState>> {
  const states = new Map<string, ShownState>();
  for (const review of reviews) {
    states.set(review.row.personId, await readShownState(store, viewer, review));
  }
  return states;
}

async function liveTeamOf(store: Store, teamId: string): Promise<StoredTeam> {
  const team = await liveTeam(store, teamId);
  refuseIf(team === null, "Такой команды нет");
  return team ?? { id: teamId, name: "", leadId: null, memberIds: [] };
}

function isId(value: string | null): value is string {
  return value !== null;
}

async function listRows(store: Store, viewer: Viewer): Promise<TeamListRow[]> {
  const teams = await readTeams(store);
  const states = await statesOf(store, viewer, await currentReviews(store, {}));
  const leadNames = await namesOf(store, teams.map(({ leadId }) => leadId).filter(isId));
  return teams.map(({ id, name, leadId, memberIds }) => ({
    id,
    name,
    leadName: leadId === null ? null : (leadNames.get(leadId) ?? null),
    members: memberIds.length,
    assessed: memberIds.filter((personId) => states.get(personId)?.state === "rated").length,
  }));
}

/**
What the cards of all the teams are drawn from, read once.
*/
interface Board {
  /**
  Everybody nobody has deleted, with the role the viewer may see.
  */
  readonly people: readonly StoredPersonCard[];
  readonly states: ReadonlyMap<string, ShownState>;
  readonly reviews: readonly OpenedReview[];
}

async function boardOf(store: Store, viewer: Viewer): Promise<Board> {
  const people = await peopleCards(store);
  const reviews = await currentReviews(store, {});
  const byPerson = new Map(reviews.map((review) => [review.row.personId, review]));
  return {
    reviews,
    people: people.map((card) => {
      const { id, role } = card;
      return { ...card, role: shownRole(viewer, { id, nextRole: role }, byPerson.get(id) ?? null) };
    }),
    states: await statesOf(store, viewer, reviews),
  };
}

function viewOf({ people, states }: Board, { id, name, leadId }: StoredTeam): TeamView {
  const members = people
    .filter(({ teamId }) => teamId === id)
    .map((card) => memberRow(card, leadId, states.get(card.id) ?? NOT_STARTED))
    .toSorted((a, b) => Number(b.isLead) - Number(a.isLead));
  return { id, name, leadId, members };
}

const choice = (person: { id: string; name: string }): PersonChoice => ({
  personId: person.id,
  name: person.name,
});

export function teamList(client: PrismaClient, viewer: Viewer): Promise<TeamListRow[]> {
  return asAdmin(client, viewer, (store) => listRows(store, viewer));
}

export function teamsOverview(client: PrismaClient, viewer: Viewer): Promise<TeamsOverview> {
  return asAdmin(client, viewer, async (store) => {
    const board = await boardOf(store, viewer);
    const teams = await readTeams(store);
    const leads = await activePeople(store);
    return {
      teams: teams.map((team) => viewOf(board, team)),
      free: board.people
        .filter((card) => card.isActive && card.teamId === null)
        .map((card) => ({ ...choice(card), role: card.role })),
      leads: leads.map((person) => choice(person)),
      closedToOwnTeam: board.reviews
        .filter((review) => isClosedToOwnTeam(review, viewer.personId))
        .map(({ row }) => row.personId),
    };
  });
}

export function teamCard(client: PrismaClient, viewer: Viewer, teamId: string): Promise<TeamView> {
  return asAdmin(client, viewer, async (store) => {
    const team = await liveTeamOf(store, teamId);
    return viewOf(await boardOf(store, viewer), team);
  });
}

/**
The team is gone for thirty days: its people wait without a team, the ratings and the checks stay.
*/
export function deleteTeam(client: PrismaClient, viewer: Viewer, teamId: string): Promise<void> {
  const actorId = viewer.personId;
  return asAdmin(client, viewer, async (store) => {
    await lockTeams(store);
    const team = await liveTeamOf(store, teamId);
    await keepOwnLead(store, actorId, () => detachTeam(store, teamId));
    await setTeamDeleted(store, teamId, new Date());
    const data = { leadId: team.leadId, memberIds: [...team.memberIds] };
    await addTrash(store, { kind: "team", refId: teamId, name: team.name, data, actorId });
    await writeDecision(store, {
      actorId,
      action: "DELETE_ENTRY",
      subject: `команда «${team.name}»`,
    });
  });
}
