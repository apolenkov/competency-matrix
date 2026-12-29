"use client";

import "./revision-list.css";

import type { JSX } from "react";

import { MOMENT_ZONE } from "../../contract/moment.ts";
import type { EntryDelta, RestorePreview, SheetRevision } from "../../contract/sheet-history.ts";
import { ConfirmLine } from "../shell/confirm-line.tsx";

const KIND_LABEL: Record<SheetRevision["kind"], string> = {
  start: "исходный лист",
  edit: "правка",
  restore: "возврат версии",
};

const WHEN_STYLE: Intl.DateTimeFormatOptions = {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: MOMENT_ZONE,
};

function whenOf(at: string): string {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? at : date.toLocaleString("ru-RU", WHEN_STYLE);
}

/**
A zero mark is an answer; only the missing one says the skill was left unanswered.
*/
function valueOf(value: number | null): string {
  return value === null ? "нет оценки" : String(value);
}

function DeltaRow({ delta }: { readonly delta: EntryDelta }): JSX.Element {
  const { name, before, after } = delta;
  return (
    <li className="rev-delta">
      {`${name}: ${valueOf(before.value)} → ${valueOf(after.value)}`}
      {before.note !== after.note && (
        <p className="rev-note">
          {`Пояснение было: ${before.note || "без пояснения"}.`}
          {` Стало: ${after.note || "без пояснения"}.`}
        </p>
      )}
    </li>
  );
}

function DeltaList({ changes }: { readonly changes: readonly EntryDelta[] }): JSX.Element {
  if (changes.length === 0) return <p className="sub">Изменений нет.</p>;
  return (
    <ul>
      {changes.map((delta) => (
        <DeltaRow key={delta.skillId} delta={delta} />
      ))}
    </ul>
  );
}

interface PreviewProperties {
  readonly preview: RestorePreview;
  readonly busy: boolean;
  readonly onRestore: () => void;
  readonly onCancel: () => void;
}

/**
Differences with no reason bring the question; otherwise the reason stands with the way to close.
*/
function PreviewBox({ preview, busy, onRestore, onCancel }: PreviewProperties): JSX.Element {
  if (preview.changes.length === 0 || preview.problem !== null) {
    return (
      <div className="rev-preview">
        <p role="alert">{preview.problem ?? "Отличий от текущей версии нет."}</p>
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>
          Закрыть
        </button>
      </div>
    );
  }
  return (
    <div className="rev-preview">
      <p>Как изменится лист</p>
      <DeltaList changes={preview.changes} />
      <ConfirmLine
        question="Вернуть эту версию?"
        note="Выбранные оценки и пояснения станут текущими. Прошлые версии останутся в истории."
        confirmLabel="Вернуть версию"
        isBusy={busy}
        onConfirm={onRestore}
        onCancel={onCancel}
      />
    </div>
  );
}

interface ItemProperties extends Omit<PreviewProperties, "preview"> {
  readonly preview: RestorePreview | null;
  readonly revision: SheetRevision;
  readonly isCurrent: boolean;
  readonly onPreview: (id: string) => void;
}

/**
The summary line of one record: when, who, which kind, and the mark of the current version.
*/
function RevisionHeading({
  revision,
  isCurrent,
}: {
  readonly revision: SheetRevision;
  readonly isCurrent: boolean;
}): JSX.Element {
  return (
    <summary>
      <time dateTime={revision.at}>{whenOf(revision.at)}</time>
      {` · ${revision.author} · ${KIND_LABEL[revision.kind]}`}
      {isCurrent && <b> · текущая версия</b>}
    </summary>
  );
}

/**
The content of one version, each case on its own branch.
A record with gaps says in plain words that it cannot be restored;
the start record marks the state before the first edit; any other lists its deltas.
*/
function RevisionBody({ revision }: { readonly revision: SheetRevision }): JSX.Element {
  if (revision.problem !== undefined) {
    return <p className="sub">{revision.problem}</p>;
  }
  if (revision.kind !== "start" && revision.changes.length === 0) {
    return <p className="sub">Нет данных для сравнения с предыдущей версией.</p>;
  }
  return revision.kind === "start" ? (
    <p className="sub">Состояние до первой правки.</p>
  ) : (
    <DeltaList changes={revision.changes} />
  );
}

function RevisionItem({ revision, isCurrent, preview, ...rest }: ItemProperties): JSX.Element {
  const asked = preview?.revisionId === revision.id ? preview : null;
  const compare = (): void => {
    rest.onPreview(revision.id);
  };
  return (
    <li className="rev-item" aria-current={isCurrent ? "true" : undefined}>
      <details>
        <RevisionHeading revision={revision} isCurrent={isCurrent} />
        <RevisionBody revision={revision} />
      </details>
      {!isCurrent && (
        <button type="button" className="btn" disabled={rest.busy} onClick={compare}>
          Сравнить
        </button>
      )}
      {asked !== null && <PreviewBox preview={asked} {...rest} />}
    </li>
  );
}

export interface RevisionListProperties {
  readonly revisions: readonly SheetRevision[];
  readonly preview: RestorePreview | null;
  readonly busy: boolean;
  readonly onPreview: (id: string) => void;
  readonly onRestore: () => void;
  readonly onCancel: () => void;
}

/**
The journal of the sheet: newest on top, one `details` per record, the current one marked,
the preview of a restore right at its record.
The server already sorts the journal, so the list keeps the incoming order as is.
*/
export function RevisionList(properties: RevisionListProperties): JSX.Element {
  const { revisions, ...rest } = properties;
  const isPristine = revisions.length > 0 && revisions.every((rev) => rev.kind === "start");
  return (
    <section className="rev-list" aria-label="История листа">
      {revisions.length === 0 && <p className="sub">История пока пуста.</p>}
      {isPristine && <p className="sub">Это начальная версия: изменений ещё не было.</p>}
      <ul>
        {revisions.map((revision, index) => (
          <RevisionItem key={revision.id} revision={revision} isCurrent={index === 0} {...rest} />
        ))}
      </ul>
    </section>
  );
}
