import { type JSX, type SyntheticEvent, useState } from "react";

import { FirstField, FormEnd } from "../admin/team-fields.tsx";
import type { ScreenActions } from "../admin/use-screen-actions.ts";
import { Select } from "./select.tsx";

const NO_NAME = "Введите имя";
const NO_TEAM = "";

/**
The server answers with the new card's id; the empty line means the person did not appear.
*/
async function createdIdOf(control: ScreenActions, name: string, teamId: string): Promise<string> {
  let createdId = "";
  const isDone = await control.didAct(async (api) => {
    const person = teamId === NO_TEAM ? { name } : { name, teamId };
    const created = await api.createPerson.mutate(person);
    createdId = created.personId;
  });
  return isDone ? createdId : "";
}

interface TeamChoice {
  readonly id: string;
  readonly name: string;
}

export interface NewPersonProperties {
  readonly control: ScreenActions;
  /**
  The teams to choose from; without them the form asks for the name alone.
  */
  readonly teams?: readonly TeamChoice[];
  /**
  The team the form opens with.
  */
  readonly teamId?: string | null;
  readonly onCreated: (personId: string) => void;
  readonly onCancel: () => void;
}

/**
The two fields of a new person with the check of the name before the request.
*/
function usePersonDraft({ control, teamId: first, onCreated }: NewPersonProperties) {
  const [name, setName] = useState("");
  const [teamId, setTeamId] = useState(first ?? NO_TEAM);
  const [ask, setAsk] = useState("");
  const create = async (): Promise<void> => {
    const trimmed = name.trim();
    setAsk(trimmed === "" ? NO_NAME : "");
    if (trimmed === "") return;
    const createdId = await createdIdOf(control, trimmed, teamId);
    if (createdId !== "") onCreated(createdId);
  };
  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void create();
  };
  return { name, setName, teamId, setTeamId, ask, submit };
}

interface TeamLineProperties {
  readonly teams: readonly TeamChoice[];
  readonly teamId: string;
  readonly isBusy: boolean;
  readonly onTeam: (teamId: string) => void;
}

function TeamLine({ teams, teamId, isBusy, onTeam }: TeamLineProperties): JSX.Element {
  return (
    <label>
      Команда
      <Select value={teamId} isBusy={isBusy} onChange={onTeam}>
        <option value={NO_TEAM}>Без команды</option>
        {teams.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </Select>
    </label>
  );
}

/**
A real form: Enter in the name creates the person, the same as the button.
*/
export function NewPersonForm(properties: NewPersonProperties): JSX.Element {
  const { control, teams = [], onCancel } = properties;
  const { name, setName, teamId, setTeamId, ask, submit } = usePersonDraft(properties);
  return (
    <form className="card pad pl-form" aria-label="Новый человек" onSubmit={submit}>
      <FirstField title="Имя" name={name} isBusy={control.busy} onName={setName} />
      {teams.length > 0 && (
        <TeamLine teams={teams} teamId={teamId} isBusy={control.busy} onTeam={setTeamId} />
      )}
      <FormEnd title="Создать человека" ask={ask} isBusy={control.busy} onCancel={onCancel} />
    </form>
  );
}
