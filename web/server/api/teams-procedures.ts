import { z } from "zod";

import type { TeamListRow, TeamView } from "../../contract/teams.ts";
import { movePerson } from "../admin/team-move.ts";
import { deleteTeam, saveTeam, teamCard, teamList } from "../admin/teams.ts";
import { id, signedIn, text } from "./procedure.ts";

const MOST_PEOPLE = 1000;

const team = z.object({ teamId: id });

export const teamsProcedures = {
  teams: signedIn.query(({ ctx: { client, viewer } }): Promise<TeamListRow[]> =>
    teamList(client, viewer),
  ),
  team: signedIn
    .input(team)
    .query(({ ctx: { client, viewer }, input: { teamId } }): Promise<TeamView> =>
      teamCard(client, viewer, teamId),
    ),
  saveTeam: signedIn
    .input(
      z.object({
        teamId: id.optional(),
        previousMembers: z.array(id).max(MOST_PEOPLE).optional(),
        name: text,
        leadId: id.nullable(),
        memberIds: z.array(id).max(MOST_PEOPLE),
      }),
    )
    .mutation(({ ctx: { client, viewer }, input }) => saveTeam(client, viewer, input)),
  movePerson: signedIn
    .input(z.object({ personId: id, teamId: id.nullable() }))
    .mutation(({ ctx: { client, viewer }, input }): Promise<void> =>
      movePerson(client, viewer, input),
    ),
  deleteTeam: signedIn
    .input(team)
    .mutation(({ ctx: { client, viewer }, input: { teamId } }): Promise<void> =>
      deleteTeam(client, viewer, teamId),
    ),
};
