import type { TeamView } from "../../contract/teams.ts";
import type { ScreenActions } from "./use-screen-actions.ts";

/**
What one save of the team screen carries: the whole team as the screen shows it.
*/
interface TeamDraft {
  readonly teamId?: string;
  readonly previousMembers?: string[];
  readonly name: string;
  readonly leadId: string | null;
  readonly memberIds: readonly string[];
}

function didSaveDraft(control: ScreenActions, draft: TeamDraft): Promise<boolean> {
  return control.didAct((api) =>
    api.saveTeam.mutate({ ...draft, memberIds: [...draft.memberIds] }),
  );
}

const memberIdsOfView = (view: TeamView): string[] => view.members.map(({ personId }) => personId);

const whole = (view: TeamView): TeamDraft => ({
  teamId: view.id,
  previousMembers: memberIdsOfView(view),
  name: view.name,
  leadId: view.leadId,
  memberIds: memberIdsOfView(view),
});

/**
The tech lead stands in the team they lead.
*/
const withLead = (memberIds: readonly string[], leadId: string | null): readonly string[] =>
  leadId === null || memberIds.includes(leadId) ? memberIds : [leadId, ...memberIds];

function didCreateTeamWithLead(
  control: ScreenActions,
  name: string,
  leadId: string | null,
): Promise<boolean> {
  return didSaveDraft(control, { name, leadId, memberIds: withLead([], leadId) });
}

function didRenameTeam(control: ScreenActions, view: TeamView, name: string): Promise<boolean> {
  return didSaveDraft(control, { ...whole(view), name });
}

function didChangeLead(
  control: ScreenActions,
  view: TeamView,
  leadId: string | null,
): Promise<boolean> {
  return didSaveDraft(control, {
    ...whole(view),
    leadId,
    memberIds: withLead(memberIdsOfView(view), leadId),
  });
}

/**
One person moves alone: the people of the teams are not sent again, so nobody else can shift with them.
*/
function didMovePerson(
  control: ScreenActions,
  personId: string,
  teamId: string | null,
): Promise<boolean> {
  return control.didAct((api) => api.movePerson.mutate({ personId, teamId }));
}

function didRemoveTeam(control: ScreenActions, view: TeamView): Promise<boolean> {
  return control.didAct((api) => api.deleteTeam.mutate({ teamId: view.id }));
}

export {
  didChangeLead as changeLead,
  didCreateTeamWithLead as createTeamWithLead,
  didMovePerson as movePerson,
  didRemoveTeam as removeTeam,
  didRenameTeam as renameTeam,
};
