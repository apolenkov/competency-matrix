"use client";

import "./dictionaries.css";

import { type JSX, type ReactNode, useState } from "react";

import type { DictionaryKind, DictionaryRow } from "../../contract/dictionaries.ts";
import type { ScreenActions } from "../admin/use-screen-actions.ts";
import { ActionIcon } from "../shell/action-icon.tsx";
import { AskLine } from "../shell/ask-line.tsx";
import { ConfirmLine } from "../shell/confirm-line.tsx";
import { dropEntryRow, moveEntryRow, saveEntryRow } from "./actions.ts";
import { ChangeSelect, EntryForm } from "./dict-fields.tsx";
import {
  BOOK_TITLES,
  canDelete,
  canMove,
  deleteAsk,
  type Draft,
  draftOf,
  entryInput,
  isBottomLevel,
  replacementOptions,
  replaceNote,
  rowNote,
  saveProblem,
  sideFieldOf,
  startingDraft,
} from "./model.ts";

interface MoveProperties {
  readonly name: string;
  readonly showUp: boolean;
  readonly showDown: boolean;
  readonly isBusy: boolean;
  readonly onMove: (step: -1 | 1) => void;
}

function MoveIcons({ name, showUp, showDown, isBusy, onMove }: MoveProperties): JSX.Element {
  const step = (value: -1 | 1): void => {
    onMove(value);
  };
  return (
    <>
      {showUp && (
        <ActionIcon
          icon="up"
          label={`Выше: ${name}`}
          isBusy={isBusy}
          onClick={() => {
            step(-1);
          }}
        />
      )}
      {showDown && (
        <ActionIcon
          icon="down"
          label={`Ниже: ${name}`}
          isBusy={isBusy}
          onClick={() => {
            step(1);
          }}
        />
      )}
    </>
  );
}

interface RowProperties {
  readonly row: DictionaryRow;
  readonly note: string;
  readonly showUp: boolean;
  readonly showDown: boolean;
  readonly deletable: boolean;
  readonly isBusy: boolean;
  readonly onEdit: () => void;
  readonly onDel: () => void;
  readonly onMove: (step: -1 | 1) => void;
}

/**
One book line: the name, what it holds and where it is used, the row icons.
*/
function DictRowView(properties: RowProperties): JSX.Element {
  const { row, note, showUp, showDown, deletable, isBusy, onEdit, onDel, onMove } = properties;
  return (
    <div className="dg-row">
      <span className="dg-txt">
        <span className="dg-name">{row.name}</span>
        {note !== "" && <span className="dg-note">{note}</span>}
      </span>
      <span className="dg-acts">
        <MoveIcons
          name={row.name}
          showUp={showUp}
          showDown={showDown}
          isBusy={isBusy}
          onMove={onMove}
        />
        <ActionIcon icon="edit" label={`Изменить: ${row.name}`} isBusy={isBusy} onClick={onEdit} />
        {deletable && (
          <ActionIcon
            icon="delete"
            label={`Удалить: ${row.name}`}
            isBusy={isBusy}
            onClick={onDel}
          />
        )}
      </span>
    </div>
  );
}

/**
What the lines of a book do when their icons are clicked, and what the form saves.
*/
interface Actions {
  readonly edit: (row: DictionaryRow) => void;
  readonly del: (row: DictionaryRow) => void;
  readonly add: () => void;
  readonly change: (draft: Draft) => void;
  readonly save: (id: string, draft: Draft) => void;
  readonly close: () => void;
}

function useBlockSave(
  properties: BlockProperties,
  setBlock: (block: Block) => void,
): (id: string, draft: Draft) => void {
  return (id, draft) => {
    void save({ ...properties, id, draft, setBlock });
  };
}

interface SaveRequest extends BlockProperties {
  readonly id: string;
  readonly draft: Draft;
  readonly setBlock: (block: Block) => void;
}

async function save({ kind, rows, control, id, draft, setBlock }: SaveRequest): Promise<void> {
  const editing = rows.find((row) => row.id === id);
  const problem = saveProblem({ kind, draft, rows, editing });
  if (problem !== "") {
    setBlock({ step: "form", id, draft, ask: problem });
    return;
  }
  if (await saveEntryRow(control, entryInput(kind, editing?.id, draft))) setBlock(NOTHING);
}

interface DropRequest {
  readonly control: ScreenActions;
  readonly kind: DictionaryKind;
  readonly row: DictionaryRow;
  readonly rep: string;
  readonly onDone: () => void;
}

async function drop({ control, kind, row, rep, onDone }: DropRequest): Promise<void> {
  const target = rep === "" ? { kind, id: row.id } : { kind, id: row.id, replacementId: rep };
  if (await dropEntryRow(control, target)) onDone();
}

/**
The last value has nothing to hand its holders to, so the delete does not pass.
*/
function LastValue({
  row,
  isBusy,
  onDone,
}: {
  readonly row: DictionaryRow;
  readonly isBusy: boolean;
  readonly onDone: () => void;
}): JSX.Element {
  return (
    <ConfirmLine
      question={`«${row.name}» — последнее значение, удалить нельзя.`}
      confirmLabel="Понятно"
      confirmClass="btn"
      onConfirm={onDone}
      onCancel={onDone}
      isBusy={isBusy}
    />
  );
}

interface AskProperties {
  readonly kind: DictionaryKind;
  readonly row: DictionaryRow;
  readonly others: readonly DictionaryRow[];
  readonly control: ScreenActions;
  readonly onDone: () => void;
}

/**
The ask on the spot: a used value first trades its holders to another one,
the last value of a book cannot leave at all.
*/
function DropAsk(properties: AskProperties): JSX.Element {
  const { kind, row, others, control, onDone } = properties;
  const isUsed = kind !== "product" && row.holders > 0;
  const [rep, setRep] = useState(others[0]?.id ?? "");
  if (isUsed && others.length === 0)
    return <LastValue row={row} isBusy={control.busy} onDone={onDone} />;
  return (
    <ConfirmLine
      {...(isUsed ? { question: replaceNote(kind, row) } : deleteAsk(row))}
      confirmLabel={isUsed ? "Заменить и удалить" : "Удалить"}
      onConfirm={() => {
        void drop({ control, kind, row, rep: isUsed ? rep : "", onDone });
      }}
      onCancel={onDone}
      isBusy={control.busy}
    >
      {isUsed && <ChangeSelect rows={others} value={rep} isBusy={control.busy} onChange={setRep} />}
    </ConfirmLine>
  );
}

export interface BlockProperties {
  readonly kind: DictionaryKind;
  readonly rows: readonly DictionaryRow[];
  /**
  The book the fields choose from: grades for a job title, levels for a grade.
  */
  readonly refs: readonly DictionaryRow[];
  readonly control: ScreenActions;
  /**
  What a line unfolds under itself: the skills of a topic.
  */
  readonly inside?: ((row: DictionaryRow) => ReactNode) | undefined;
}

/**
What one block is doing: adding a line, editing one, asking about a delete, or resting.
*/
type Block =
  | { readonly step: "none" }
  | { readonly step: "form"; readonly id: string; readonly draft: Draft; readonly ask: string }
  | { readonly step: "del"; readonly id: string };

const NOTHING: Block = { step: "none" };

function useBlock(properties: BlockProperties): [Block, Actions] {
  const { kind, refs } = properties;
  const [block, setBlock] = useState<Block>(NOTHING);
  const save = useBlockSave(properties, setBlock);
  return [
    block,
    {
      edit: (row) => {
        setBlock({ step: "form", id: row.id, draft: draftOf(row), ask: "" });
      },
      del: (row) => {
        setBlock({ step: "del", id: row.id });
      },
      add: () => {
        setBlock({ step: "form", id: "", draft: startingDraft(kind, refs), ask: "" });
      },
      change: (draft) => {
        setBlock((now) => (now.step === "form" ? { ...now, draft } : now));
      },
      save,
      close: () => {
        setBlock(NOTHING);
      },
    },
  ];
}

interface PlaceProperties extends BlockProperties {
  readonly row: DictionaryRow;
  readonly block: Block;
  readonly actions: Actions;
}

/**
The question about the delete of a line, in the place of the line.
*/
function DropPlace(properties: PlaceProperties): JSX.Element {
  const { kind, row, rows, control, actions } = properties;
  return (
    <DropAsk
      kind={kind}
      row={row}
      others={replacementOptions(rows, row.id)}
      control={control}
      onDone={actions.close}
    />
  );
}

/**
The fields of a book, open under the head or in the place of one line.
*/
function FormPlace(properties: {
  readonly book: BlockProperties;
  readonly block: Extract<Block, { readonly step: "form" }>;
  readonly actions: Actions;
}): JSX.Element {
  const { book, block, actions } = properties;
  const isBottom = isBottomLevel(book.kind, book.rows, block.id);
  return (
    <>
      <EntryForm
        isJob={book.kind === "job"}
        side={sideFieldOf(book.kind)}
        fields={{ draft: block.draft, isBusy: book.control.busy, onChange: actions.change }}
        refs={book.refs}
        isBottom={isBottom}
        onSave={() => {
          actions.save(block.id, block.draft);
        }}
        onCancel={actions.close}
      />
      <AskLine text={block.ask} className="dg-ask" />
    </>
  );
}

interface LineProperties extends PlaceProperties {
  readonly index: number;
}

/**
One place of a book: the line itself, or the form that took its place.
*/
function Line(properties: LineProperties): JSX.Element {
  const { kind, row, rows, refs, control, block, actions } = properties;
  const book = { kind, rows, refs, control };
  if (block.step === "form" && block.id === row.id) {
    return <FormPlace book={book} block={block} actions={actions} />;
  }
  return (
    <div className="ask-place">
      <LineRow {...properties} />
      {properties.inside?.(row)}
      {block.step === "del" && block.id === row.id && <DropPlace {...properties} />}
    </div>
  );
}

function LineRow({ kind, row, rows, refs, control, index, actions }: LineProperties): JSX.Element {
  const isMovable = canMove(kind);
  return (
    <DictRowView
      row={row}
      note={rowNote(kind, row, refs)}
      showUp={isMovable && index > 0}
      showDown={isMovable && index < rows.length - 1}
      deletable={canDelete(kind, row)}
      isBusy={control.busy}
      onEdit={() => {
        actions.edit(row);
      }}
      onDel={() => {
        actions.del(row);
      }}
      onMove={(step) => {
        void moveEntryRow(control, { kind, id: row.id, step });
      }}
    />
  );
}

/**
The form of a block when it adds a line: the book has no place of its own for it yet. It is the
same form as the one editing a line, so a refused save speaks the same here and there.
*/
function AddPlace(properties: {
  readonly book: BlockProperties;
  readonly block: Extract<Block, { readonly step: "form" }>;
  readonly actions: Actions;
}): JSX.Element {
  return <FormPlace {...properties} />;
}

/**
One reference book on the screen: its lines with order, edit and delete, and its form.
The scale only renames and moves its steps, so it asks for no adding or deleting.
*/
export function DictBlock(properties: BlockProperties): JSX.Element {
  const { kind, rows, control } = properties;
  const [block, actions] = useBlock(properties);
  const isAdd = block.step === "form" && block.id === "";
  const book = properties;
  return (
    <section className="card dg" aria-label={BOOK_TITLES[kind]}>
      <h3>{BOOK_TITLES[kind]}</h3>
      {rows.length === 0 && !isAdd && <p className="dg-empty">Пока пусто.</p>}
      {rows.map((row, index) => (
        <Line
          key={row.id}
          {...properties}
          row={row}
          index={index}
          block={block}
          actions={actions}
        />
      ))}
      {isAdd && <AddPlace book={book} block={block} actions={actions} />}
      {isAdd || kind === "scale" ? null : (
        <div className="dg-add">
          <button type="button" className="link" disabled={control.busy} onClick={actions.add}>
            + Добавить
          </button>
        </div>
      )}
    </section>
  );
}
