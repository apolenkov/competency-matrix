"use client";

import "../people/people.css";

import { type JSX, type SyntheticEvent, useState } from "react";

import type { TeamsOverview } from "../../contract/teams.ts";
import { Band, type Nav } from "../band.tsx";
import { NewPersonForm } from "../people/new-person.tsx";
import { Select } from "../people/select.tsx";
import { personWord } from "./model.ts";
import { Problem } from "./problem.tsx";
import { createTeamWithLead } from "./team-actions.ts";
import { TeamBlock } from "./team-block.tsx";
import { FirstField, FormEnd } from "./team-fields.tsx";
import { nameProblem } from "./team-model.ts";
import { createdPlace, TeamPeople } from "./team-people.tsx";
import { placeOf, type TeamsBoard, useLanding, useTeamsBoard } from "./use-teams-board.ts";

// The head names the section as one word; the open tab says which of its screens is shown.
const TITLE = "Люди";

interface BoardProperties {
  readonly board: TeamsBoard;
}

/**
The two fields of a new team with the check of the name before the first request.
*/
function useTeamDraft({ control, teams, finish }: TeamsBoard) {
  const [name, setName] = useState("");
  const [leadId, setLeadId] = useState("");
  const [ask, setAsk] = useState("");
  const create = async (): Promise<void> => {
    const taken = teams.map((team) => team.name);
    const problem = nameProblem(name, taken);
    setAsk(problem);
    if (problem !== "") return;
    const title = name.trim();
    if (await createTeamWithLead(control, title, leadId === "" ? null : leadId)) finish(title);
  };
  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void create();
  };
  return { name, setName, leadId, setLeadId, ask, submit };
}

function NewTeamForm({ board }: BoardProperties): JSX.Element {
  const { control, leads, close } = board;
  const { name, setName, leadId, setLeadId, ask, submit } = useTeamDraft(board);
  return (
    <form className="card pad pl-form" aria-label="Новая команда" onSubmit={submit}>
      <FirstField title="Название" name={name} isBusy={control.busy} onName={setName} />
      <label>
        Лид
        <Select value={leadId} isBusy={control.busy} onChange={setLeadId}>
          <option value="">Не выбран</option>
          {leads.map((person) => (
            <option key={person.personId} value={person.personId}>
              {person.name}
            </option>
          ))}
        </Select>
      </label>
      <FormEnd title="Создать команду" ask={ask} isBusy={control.busy} onCancel={close} />
    </form>
  );
}

interface OpenerProperties extends BoardProperties {
  readonly form: "person" | "team";
  readonly title: string;
  readonly className: string;
}

function Opener({ board, form, title, className }: OpenerProperties): JSX.Element {
  const button = useLanding<HTMLButtonElement>(board.landing === placeOf(form));
  return (
    <button
      ref={button}
      type="button"
      className={className}
      disabled={board.control.busy}
      onClick={() => {
        board.open(form);
      }}
    >
      {title}
    </button>
  );
}

/**
The top of the screen: the two buttons at the right, or the form of the pressed one in their place.
*/
function Top({ board }: BoardProperties): JSX.Element {
  const { control, teams, close, finish } = board;
  if (board.isOpen("team")) return <NewTeamForm board={board} />;
  if (board.isOpen("person")) {
    return (
      <NewPersonForm
        control={control}
        teams={teams}
        onCreated={(personId) => {
          finish(createdPlace(personId));
        }}
        onCancel={close}
      />
    );
  }
  return (
    <div className="pl-tools tm-top">
      <Opener board={board} form="person" title="+ Новый человек" className="btn p" />
      <Opener board={board} form="team" title="+ Новая команда" className="btn" />
    </div>
  );
}

/**
The last block: the people without a team. With nobody in it there is no block.
*/
function FreeBlock({ board }: BoardProperties): JSX.Element | null {
  const { free } = board;
  if (free.length === 0) return null;
  return (
    <section className="card pl-group tm-team" aria-label="Без команды">
      <div className="tm-head">
        <h2>
          Без команды
          <span className="sub small">{`${String(free.length)} ${personWord(free.length)}`}</span>
        </h2>
      </div>
      <TeamPeople board={board} people={free} teamId={null} />
    </section>
  );
}

export interface TeamsScreenProperties {
  readonly overview: TeamsOverview;
  readonly nav: Nav;
  readonly viewerId: string;
}

/**
The teams one under another, each across the whole width, and the people without a team at the end.
People and teams are both added here, and a person changes team by the choice in their row.
*/
export function TeamsScreen({ overview, nav, viewerId }: TeamsScreenProperties): JSX.Element {
  const board = useTeamsBoard(overview, viewerId);
  return (
    <>
      <Band nav={nav} crumbs={[]} title={TITLE} />
      <main id="main-content" className="wrap ad-page pl-page">
        <Problem text={board.control.problem} />
        <Top board={board} />
        {board.teams.length === 0 && (
          <p className="card pl-empty">Команд пока нет. Создайте первую.</p>
        )}
        {board.teams.map((view) => (
          <TeamBlock key={view.id} board={board} view={view} />
        ))}
        <FreeBlock board={board} />
      </main>
    </>
  );
}
