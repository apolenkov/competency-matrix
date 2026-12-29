import { type JSX, type SyntheticEvent, useState } from "react";

import type { TeamView } from "../../contract/teams.ts";
import { NewPersonForm } from "../people/new-person.tsx";
import { Select } from "../people/select.tsx";
import { DeleteConfirm } from "../shell/confirm-line.tsx";
import { personWord } from "./model.ts";
import { changeLead, movePerson, removeTeam, renameTeam } from "./team-actions.ts";
import { FirstField, FormEnd } from "./team-fields.tsx";
import { closedWord, deleteAsk, nameProblem } from "./team-model.ts";
import { createdPlace, movedPlace, TeamPeople } from "./team-people.tsx";
import { placeOf, type TeamsBoard, useLanding } from "./use-teams-board.ts";

interface TeamProperties {
  readonly board: TeamsBoard;
  readonly view: TeamView;
}

function LeadPick({ board, view }: TeamProperties): JSX.Element {
  const { control, leads } = board;
  return (
    <label className="tm-pick">
      Лид
      <Select
        hint={`Лид команды: ${view.name}`}
        isBusy={control.busy}
        value={view.leadId ?? ""}
        onChange={(value) => {
          void changeLead(control, view, value === "" ? null : value);
        }}
      >
        <option value="">Не выбран</option>
        {leads.map(({ personId, name }) => (
          <option key={personId} value={personId}>
            {name}
          </option>
        ))}
      </Select>
    </label>
  );
}

interface ToolProperties extends TeamProperties {
  readonly form: "rename" | "delete" | "add";
  readonly title: string;
}

/**
A button of the team that unfolds its form under it, and folds it back with the second press.
*/
function Tool({ board, view, form, title }: ToolProperties): JSX.Element {
  const isOpen = board.isOpen(form, view.id);
  const isNewTeam = form === "add" && board.landing === view.name;
  const button = useLanding<HTMLButtonElement>(
    isNewTeam || board.landing === placeOf(form, view.id),
  );
  return (
    <button
      ref={button}
      type="button"
      className="link"
      disabled={board.control.busy}
      aria-expanded={isOpen}
      aria-label={`${title}: ${view.name}`}
      onClick={() => {
        if (isOpen) board.close();
        else board.open(form, view.id);
      }}
    >
      {title}
    </button>
  );
}

function TeamHead({ board, view }: TeamProperties): JSX.Element {
  const count = view.members.length;
  return (
    <div className="tm-head">
      <h2>
        {view.name}
        <span className="sub small">{`${String(count)} ${personWord(count)}`}</span>
      </h2>
      <LeadPick board={board} view={view} />
      <div className="tm-acts">
        <Tool board={board} view={view} form="rename" title="Переименовать" />
        <Tool board={board} view={view} form="delete" title="Удалить" />
      </div>
    </div>
  );
}

/**
The name being typed with the check before the request: a name held by another team is stopped here,
and the server keeps its own check for what raced ahead.
*/
function RenameForm({ board, view }: TeamProperties): JSX.Element {
  const { control, teams, close } = board;
  const [name, setName] = useState(view.name);
  const [ask, setAsk] = useState("");
  const save = async (): Promise<void> => {
    const others = teams.filter(({ id }) => id !== view.id).map((team) => team.name);
    const problem = nameProblem(name, others);
    setAsk(problem);
    if (problem === "" && (await renameTeam(control, view, name.trim()))) close();
  };
  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void save();
  };
  return (
    <form className="pl-form tm-under" aria-label={`Переименовать: ${view.name}`} onSubmit={submit}>
      <FirstField title="Новое название" name={name} isBusy={control.busy} onName={setName} />
      <FormEnd title="Сохранить" ask={ask} isBusy={control.busy} onCancel={close} />
    </form>
  );
}

function DeleteAsk({ board, view }: TeamProperties): JSX.Element {
  const { control, close } = board;
  return (
    <div className="tm-under">
      <DeleteConfirm
        ask={deleteAsk(view.name, view.members.length)}
        isBusy={control.busy}
        drop={async () => {
          if (await removeTeam(control, view)) close();
        }}
        onCancel={close}
      />
    </div>
  );
}

interface ItemProperties {
  readonly title: string;
  readonly isBusy: boolean;
  readonly onPress: () => void;
}

function AddItem({ title, isBusy, onPress }: ItemProperties): JSX.Element {
  return (
    <button type="button" className="tm-item" disabled={isBusy} onClick={onPress}>
      {title}
    </button>
  );
}

function offered({ board, view }: TeamProperties) {
  return board.free.map(({ personId, name }) => {
    const isClosed = board.isClosed(view, personId);
    return { personId, isClosed, title: isClosed ? closedWord(name) : name };
  });
}

/**
The people without a team, one press takes a person in; the last line is for somebody who is not here yet.
*/
function AddList({ board, view }: TeamProperties): JSX.Element {
  const { control, free, finish, open } = board;
  const take = async (personId: string): Promise<void> => {
    if (await movePerson(control, personId, view.id)) finish(movedPlace(personId));
  };
  return (
    <div className="tm-list" role="group" aria-label={`Кого добавить: ${view.name}`}>
      {free.length === 0 && <p className="sub">Свободных людей нет</p>}
      {offered({ board, view }).map(({ personId, title, isClosed }) => (
        <AddItem
          key={personId}
          title={title}
          isBusy={control.busy || isClosed}
          onPress={() => {
            void take(personId);
          }}
        />
      ))}
      <AddItem
        title="Новый человек"
        isBusy={control.busy}
        onPress={() => {
          open("person", view.id);
        }}
      />
    </div>
  );
}

function TeamFoot({ board, view }: TeamProperties): JSX.Element {
  const { control, teams, finish } = board;
  if (board.isOpen("person", view.id)) {
    return (
      <NewPersonForm
        control={control}
        teams={teams}
        teamId={view.id}
        onCreated={(personId) => {
          finish(createdPlace(personId));
        }}
        onCancel={() => {
          finish(placeOf("add", view.id));
        }}
      />
    );
  }
  return (
    <div className="tm-foot">
      <Tool board={board} view={view} form="add" title="+ Добавить человека" />
      {board.isOpen("add", view.id) && <AddList board={board} view={view} />}
    </div>
  );
}

/**
One team across the whole width: the head with the lead and the name, the people, the way to add one.
*/
export function TeamBlock({ board, view }: TeamProperties): JSX.Element {
  return (
    <section
      className="card pl-group tm-team"
      id={`team-${view.id}`}
      aria-label={`Команда: ${view.name}`}
    >
      <TeamHead board={board} view={view} />
      {board.isOpen("rename", view.id) && <RenameForm board={board} view={view} />}
      {board.isOpen("delete", view.id) && <DeleteAsk board={board} view={view} />}
      {view.members.length === 0 ? (
        <p className="tm-empty">В команде пока никого</p>
      ) : (
        <TeamPeople board={board} people={view.members} teamId={view.id} />
      )}
      <TeamFoot board={board} view={view} />
    </section>
  );
}
