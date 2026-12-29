"use client";

import "./deleted.css";

import type { JSX } from "react";

import type { TrashEntry, TrashKind } from "../../contract/people.ts";
import type { ScreenActions } from "../admin/use-screen-actions.ts";

const KIND_WORD: Readonly<Record<TrashKind, string>> = {
  team: "команда",
  role: "роль",
  skill: "навык",
  person: "человек",
  dictionary: "значение справочника",
};

function RestoreRow({
  entry,
  control,
}: {
  readonly entry: TrashEntry;
  readonly control: ScreenActions;
}): JSX.Element {
  const back = async (): Promise<void> => {
    await control.didAct((api) => api.restore.mutate({ trashId: entry.id }));
  };
  return (
    <tr>
      <td>{`${KIND_WORD[entry.kind]}: ${entry.name}`}</td>
      <td>{entry.deletedOn}</td>
      <td>
        <button
          type="button"
          className="btn"
          disabled={control.busy}
          onClick={() => {
            void back();
          }}
        >
          Вернуть
        </button>
      </td>
    </tr>
  );
}

interface DeletedProperties {
  readonly entries: readonly TrashEntry[];
  readonly isOpen?: boolean;
  readonly control: ScreenActions;
}

export function DeletedEntries({ entries, control, isOpen }: DeletedProperties): JSX.Element {
  return (
    <details open={isOpen} id="deleted" className="tr-panel">
      <summary className="link">Вернуть удалённое</summary>
      <p className="tr-note">Запись можно вернуть в течение 30 дней после удаления.</p>
      <div className="card tr-wrap">
        <table className="tr-table">
          <thead>
            <tr>
              <th scope="col">Что</th>
              <th scope="col">Когда</th>
              <th aria-label="Вернуть" />
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <RestoreRow entry={entry} control={control} key={entry.id} />
            ))}
          </tbody>
        </table>
        {entries.length === 0 && <p className="tr-empty">Здесь пусто.</p>}
      </div>
    </details>
  );
}
