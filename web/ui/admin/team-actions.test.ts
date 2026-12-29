// What the screen of a team sends: the tech lead always stands among the people of the team.
import assert from "node:assert/strict";
import test from "node:test";

import type { TeamView } from "../../contract/teams.ts";
import type { ApiClient } from "../data/api-client.ts";
import { changeLead, createTeamWithLead, movePerson } from "./team-actions.ts";
import type { ScreenActions } from "./use-screen-actions.ts";

type Sent = Parameters<ApiClient["saveTeam"]["mutate"]>[0];
type Moved = Parameters<ApiClient["movePerson"]["mutate"]>[0];

/**
The actions of a screen that write down what would go to the server.
*/
function recorder(): {
  readonly control: ScreenActions;
  readonly sent: Sent[];
  readonly moved: Moved[];
} {
  const sent: Sent[] = [];
  const moved: Moved[] = [];
  const saveTeam = {
    mutate: (team: Sent) => {
      sent.push(team);
      return Promise.resolve();
    },
  };
  const moving = {
    mutate: (move: Moved) => {
      moved.push(move);
      return Promise.resolve();
    },
  };
  const control: ScreenActions = {
    problem: "",
    busy: false,
    didAct: async (work) => {
      await work({ saveTeam, movePerson: moving } as unknown as ApiClient);
      return true;
    },
  };
  return { sent, moved, control };
}

const member = (personId: string): TeamView["members"][number] => ({
  personId,
  name: personId,
  jobTitle: null,
  grade: null,
  role: null,
  isFemale: false,
  state: "none",
  draft: null,
  isLead: personId === "old",
});

test("a new team takes its tech lead in, and a team without one stays empty", async () => {
  const { control, sent } = recorder();
  await createTeamWithLead(control, "Ядро", "anna");
  await createTeamWithLead(control, "Край", null);
  assert.deepEqual(sent, [
    { name: "Ядро", leadId: "anna", memberIds: ["anna"] },
    { name: "Край", leadId: null, memberIds: [] },
  ]);
});

test("a changed tech lead joins the team once, and the former one stays in it", async () => {
  const { control, sent } = recorder();
  const members = [member("old"), member("maria")];
  const view: TeamView = { id: "t", name: "Ядро", leadId: "old", members };
  await changeLead(control, view, "anna");
  await changeLead(control, view, "maria");
  await changeLead(control, view, null);
  for (const draft of sent) assert.deepEqual(draft.previousMembers, ["old", "maria"]);
  assert.deepEqual(
    sent.map(({ leadId, memberIds }) => [leadId, memberIds]),
    [
      ["anna", ["anna", "old", "maria"]],
      ["maria", ["old", "maria"]],
      [null, ["old", "maria"]],
    ],
  );
});

test("a moved person goes alone, and no team is sent with them", async () => {
  const { control, sent, moved } = recorder();
  await movePerson(control, "anna", "t");
  await movePerson(control, "anna", null);
  assert.deepEqual(moved, [
    { personId: "anna", teamId: "t" },
    { personId: "anna", teamId: null },
  ]);
  assert.deepEqual(sent, []);
});
