/**
One person changes team, comes into one or leaves it: a single action, so nobody is seen between two teams.
*/
import type { Viewer } from "../../../src/logic/review/access.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { Refusal, refuseIf } from "../refusal.ts";
import type { Store } from "../store/database.ts";
import { changedPart, writeDecision } from "../store/journal.ts";
import { lockCurrentReviews } from "../store/reviews.ts";
import {
  liveTeam,
  lockTeams,
  type Standing,
  standingOf,
  teamLeadsOf,
  writePersonTeam,
} from "../store/teams.ts";
import { followLead, keepOwnLead, type ReviewerChange } from "./reviewers.ts";
import { asAdmin } from "./work.ts";

const NO_PERSON = "Такого человека нет среди действующих";
const NO_TEAM = "Такой команды нет";
const LEADS_TEAM = "Сначала смените лида";

export interface TeamMove {
  readonly personId: string;
  /**
  Null takes the person out of the team.
  */
  readonly teamId: string | null;
}

async function leadOver(store: Store, personId: string): Promise<string | null> {
  const leads = await teamLeadsOf(store, [personId]);
  return leads.get(personId) ?? null;
}

/**
Writes the team of a person and moves the open review after it. The caller holds the locks and the refusals.
*/
export async function standInTeam(
  store: Store,
  { actorId, personId, teamId }: TeamMove & { readonly actorId: string },
): Promise<ReviewerChange | undefined> {
  const fromLead = await leadOver(store, personId);
  await writePersonTeam(store, personId, teamId);
  const toLead = await leadOver(store, personId);
  return followLead(store, { actorId, personId, fromLead, toLead, isTransfer: teamId !== null });
}

async function teamNameOf(store: Store, teamId: string | null): Promise<string | null> {
  if (teamId === null) return null;
  const team = await liveTeam(store, teamId);
  if (team === null) throw new Refusal(NO_TEAM);
  return team.name;
}

/**
Somebody who no longer works can be let go, but no team takes them in.
*/
async function movable(store: Store, { personId, teamId }: TeamMove): Promise<Standing> {
  const person = await standingOf(store, personId);
  if (person === null) throw new Refusal(NO_PERSON);
  refuseIf(teamId !== null && !person.isActive, NO_PERSON);
  return person;
}

/**
The tech lead stays in the team they lead until it has another one: without them its people would lose
their reviewer unnoticed.
*/
export function movePerson(client: PrismaClient, viewer: Viewer, move: TeamMove): Promise<void> {
  const actorId = viewer.personId;
  const { personId, teamId } = move;
  return asAdmin(client, viewer, async (store) => {
    await lockTeams(store);
    await lockCurrentReviews(store);
    const { team, isLead } = await movable(store, move);
    const name = await teamNameOf(store, teamId);
    const subject = changedPart("команда", team?.name ?? null, name);
    if (subject === null) return;
    refuseIf(isLead, LEADS_TEAM);
    const change = await keepOwnLead(store, actorId, () =>
      standInTeam(store, { actorId, ...move }),
    );
    await writeDecision(store, {
      actorId,
      action: "CHANGE_PERSON",
      targetId: personId,
      subject,
      ...change,
    });
  });
}
