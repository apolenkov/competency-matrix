import Link from "next/link";
import type { JSX } from "react";

import type { TeamsOverview } from "../../contract/teams.ts";
import { Avatar } from "../avatar.tsx";
import { Select } from "../people/select.tsx";
import { movePerson } from "./team-actions.ts";
import { closedWord } from "./team-model.ts";
import { type TeamsBoard, useLanding } from "./use-teams-board.ts";

const NO_TEAM = "";

interface RowProperties {
  readonly board: TeamsBoard;
  readonly person: TeamsOverview["free"][number] & { readonly isLead?: boolean };
  /**
  The team of the block the row stands in; null among the people without a team.
  */
  readonly teamId: string | null;
}

/**
The places of a person for the cursor: a moved one is found without the scroll, a new one with it.
*/
export const movedPlace = (personId: string): string => `moved ${personId}`;
export const createdPlace = (personId: string): string => `created ${personId}`;

function usePersonLanding({ landing }: TeamsBoard, personId: string) {
  const isCreated = landing === createdPlace(personId);
  const isLanded = isCreated || landing === movedPlace(personId);
  return useLanding<HTMLSelectElement>(isLanded, isCreated);
}

function TeamOption({
  team,
  isClosed,
}: {
  readonly team: TeamsOverview["teams"][number];
  readonly isClosed: boolean;
}): JSX.Element {
  return (
    <option value={team.id} disabled={isClosed}>
      {isClosed ? closedWord(team.name) : team.name}
    </option>
  );
}

/**
The team of a person as a list: another choice moves them at once.
*/
function TeamPick({ board, person, teamId }: RowProperties): JSX.Element {
  const { control, teams } = board;
  const { personId, name } = person;
  const field = usePersonLanding(board, personId);
  const move = (value: string): void => {
    board.land(movedPlace(personId));
    void movePerson(control, personId, value === NO_TEAM ? null : value);
  };
  return (
    <label className="tm-pick">
      <span className="tm-cap">Команда</span>
      <Select
        hint={`Команда: ${name}`}
        field={field}
        isBusy={control.busy}
        value={teamId ?? NO_TEAM}
        onChange={move}
      >
        <option value={NO_TEAM}>Без команды</option>
        {teams.map((team) => (
          <TeamOption
            key={team.id}
            team={team}
            isClosed={team.id !== teamId && board.isClosed(team, personId)}
          />
        ))}
      </Select>
    </label>
  );
}

/**
The tech lead has no choice of a team: the server keeps them in the one they lead, and the row says why.
*/
function PersonRow({ board, person, teamId }: RowProperties): JSX.Element {
  const { personId, name, role, isLead = false } = person;
  return (
    <div className="pl-line tm-line" data-person={personId}>
      <span className="person">
        <Avatar name={name} />
        <span className="tm-name">
          <Link className="link nm" href={`/admin/person/${personId}`}>
            {name}
          </Link>
          {isLead && <span className="tag i">Лид</span>}
        </span>
      </span>
      <span className="tm-role">{role ?? "—"}</span>
      {isLead ? (
        <span className="tm-stay">Чтобы перевести, сначала смените лида</span>
      ) : (
        <TeamPick board={board} person={person} teamId={teamId} />
      )}
    </div>
  );
}

interface TeamPeopleProperties extends Omit<RowProperties, "person"> {
  readonly people: readonly RowProperties["person"][];
}

/**
The rows of one block, in the look of the list of people.
*/
export function TeamPeople({ board, people, teamId }: TeamPeopleProperties): JSX.Element {
  return (
    <>
      <div className="pl-line pl-labels tm-labels" aria-hidden="true">
        <span>Человек</span>
        <span>Роль</span>
        <span>Команда</span>
      </div>
      {people.map((person) => (
        <PersonRow key={person.personId} board={board} person={person} teamId={teamId} />
      ))}
    </>
  );
}
