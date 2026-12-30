"use client";

import "./roles.css";

import Link from "next/link";
import { type JSX, type ReactNode, useState } from "react";

import type { CatalogSkill, RoleRow } from "../../contract/catalog.ts";
import type { Dictionaries } from "../../contract/dictionaries.ts";
import type { TrashEntry } from "../../contract/people.ts";
import type { SuggestionQueue } from "../../contract/personal.ts";
import { Problem } from "../admin/problem.tsx";
import { Cancel, ChoiceField, NameField } from "../admin/team-fields.tsx";
import { type ScreenActions, useScreenActions } from "../admin/use-screen-actions.ts";
import { Band, type Nav } from "../band.tsx";
import { SkillSuggestions } from "../data/skill-suggestions.tsx";
import { DeletedEntries } from "../dictionaries/deleted.tsx";
import { Books } from "../dictionaries/dictionaries-screen.tsx";
import { TAB_BOOKS } from "../dictionaries/model.ts";
import { Icon } from "../picker/icon.tsx";
import { PageHead } from "../shell/page-head.tsx";
import { createRole } from "./actions.ts";

const WEIGHTLESS_NOTE =
  "«Анализ» и «Люди» считают только навыки, которые входят в балл. Остальные нужные навыки " +
  "оценивают, но веса в роли у них нет, и балл они не меняют.";

/**
Opens one role: both its name and the arrow lead to the role's own screen.
*/
function RoleRowView({ row }: { readonly row: RoleRow }): JSX.Element {
  const address = `/admin/roles/${row.id}`;
  return (
    <tr>
      <td>
        <Link className="rl-open" href={address}>
          {row.name}
        </Link>
      </td>
      <td data-label="Нужных навыков">{String(row.needed)}</td>
      <td data-label="Входят в балл">{String(row.scored)}</td>
      <td className="rl-opnc" aria-hidden="true">
        <Link className="rl-open" href={address} tabIndex={-1}>
          <Icon shape="right" />
        </Link>
      </td>
    </tr>
  );
}

function RolesTable({ rows }: { readonly rows: readonly RoleRow[] }): JSX.Element {
  return (
    <div className="card rl-wrap">
      <table className="rl-table">
        <thead>
          <tr>
            <th scope="col">Роль</th>
            <th scope="col">Нужных навыков</th>
            <th scope="col">Входят в балл</th>
            <th aria-label="Открыть" />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <RoleRowView key={row.id} row={row} />
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="rl-empty">Ролей пока нет. Создайте первую.</p>}
    </div>
  );
}

interface FormProperties {
  readonly rows: readonly RoleRow[];
  readonly control: ScreenActions;
  readonly onDone: () => void;
}

/**
The two fields of a new role; the name check itself belongs to the server.
*/
function useNewRole({ control, onDone }: FormProperties) {
  const [name, setName] = useState("");
  const [baseId, setBaseId] = useState("");
  const create = async (): Promise<void> => {
    if (await createRole(control, { name, baseId })) onDone();
  };
  return { name, baseId, setName, setBaseId, create };
}

interface ActProperties {
  readonly control: ScreenActions;
  readonly label: string;
  readonly create: () => void;
  readonly onDone: () => void;
}

/**
The button row of a form on the spot; the server's Problem answers what stopped it.
*/
function FormActions({ control, label, create, onDone }: ActProperties): JSX.Element {
  return (
    <div className="rl-form-acts">
      <button
        type="button"
        className="btn p"
        disabled={control.busy}
        onClick={() => {
          create();
        }}
      >
        {label}
      </button>
      <Cancel isBusy={control.busy} onCancel={onDone} />
    </div>
  );
}

/**
The opening of a new role: its name and the role to take as a base.
*/
function NewRoleForm(properties: FormProperties): JSX.Element {
  const { rows, control, onDone } = properties;
  const draft = useNewRole(properties);
  return (
    <section className="card pad rl-form-new" aria-label="Новая роль">
      <div className="rl-form">
        <NameField
          title="Название"
          name={draft.name}
          isBusy={control.busy}
          onName={draft.setName}
        />
        <BasePick
          rows={rows}
          baseId={draft.baseId}
          isBusy={control.busy}
          onBase={draft.setBaseId}
        />
      </div>
      <FormActions
        control={control}
        label="Создать роль"
        create={() => {
          void draft.create();
        }}
        onDone={onDone}
      />
    </section>
  );
}

/**
The roles whose needed marks a new role can take as its own.
*/
function BasePick(properties: {
  readonly rows: readonly RoleRow[];
  readonly baseId: string;
  readonly isBusy: boolean;
  readonly onBase: (baseId: string) => void;
}): JSX.Element {
  const { rows, baseId, isBusy, onBase } = properties;
  return (
    <ChoiceField
      title="За основу"
      hint="Роль, чьи нужные оценки взять"
      isBusy={isBusy}
      value={baseId}
      onChange={onBase}
    >
      <option value="">с нуля</option>
      {rows.map((role) => (
        <option key={role.id} value={role.id}>
          {role.name}
        </option>
      ))}
    </ChoiceField>
  );
}

/**
The head of the list: the button that opens the new role, hiding while it is open.
*/
function NewRoleHead({ isNew, onOpen }: { readonly isNew: boolean; readonly onOpen: () => void }) {
  if (isNew) return null;
  return (
    <button
      type="button"
      className="btn p"
      onClick={() => {
        onOpen();
      }}
    >
      + Новая роль
    </button>
  );
}

export interface RolesListProperties {
  readonly rows: readonly RoleRow[];
  readonly queue: SuggestionQueue;
  readonly books: Dictionaries;
  readonly skills: readonly CatalogSkill[];
  readonly nav: Nav;
  readonly viewerId: string;
  readonly deleted: readonly TrashEntry[];
}

interface BodyProperties {
  readonly rows: readonly RoleRow[];
  readonly control: ScreenActions;
  readonly isNew: boolean;
  readonly onNew: (isNew: boolean) => void;
  /**
  Everything under the table: the offered skills, the topics and the scale.
  */
  readonly below: ReactNode;
}

/**
The work part of the screen: the new-role head, the ask, the table.
*/
function RolesBody({ rows, control, isNew, onNew, below }: BodyProperties): JSX.Element {
  return (
    <main id="main-content" className="wrap ad-page">
      <PageHead crumbs={[]}>
        <NewRoleHead
          isNew={isNew}
          onOpen={() => {
            onNew(true);
          }}
        />
      </PageHead>
      <Problem text={control.problem} />
      {isNew && (
        <NewRoleForm
          rows={rows}
          control={control}
          onDone={() => {
            onNew(false);
          }}
        />
      )}
      <RolesTable rows={rows} />
      {rows.some(({ needed, scored }) => needed > scored) && (
        <p className="sub">{WEIGHTLESS_NOTE}</p>
      )}
      {below}
    </main>
  );
}

/**
The roles as lines: the needed skills and the way to build a new role.
*/
export function RolesList(properties: RolesListProperties): JSX.Element {
  const { rows, queue, books, skills, nav, viewerId } = properties;
  const control = useScreenActions(viewerId);
  const [isNew, setIsNew] = useState(false);
  return (
    <>
      <Band nav={nav} crumbs={[]} title="Справочники" />
      <RolesBody
        rows={rows}
        control={control}
        isNew={isNew}
        onNew={setIsNew}
        below={
          <>
            <SkillSuggestions queue={queue} viewerId={viewerId} />
            <Books kinds={TAB_BOOKS.skills} books={books} skills={skills} control={control} />
            <DeletedEntries entries={properties.deleted} control={control} />
          </>
        }
      />
    </>
  );
}
