"use client";

import { type JSX, type SyntheticEvent, useLayoutEffect, useState } from "react";

import type { PersonView } from "../../contract/person.ts";
import type { PersonOptions } from "../../contract/person.ts";
import type { PersonEdit } from "../../contract/person.ts";
import { productEdit } from "../../contract/product-edit.ts";
import { RATING_MODE, RATING_MODE_NAMES, RATING_MODES } from "../../contract/rating-mode.ts";
import { NameField } from "../admin/team-fields.tsx";
import {
  afterCard,
  type CardPicks,
  modeEdit,
  pickMode,
  pickReviewer,
  reviewerEdit,
  shownMode,
  shownReviewer,
  startedPicks,
} from "./card-picks.ts";
import { EmailField, OwnEmailAsk } from "./email-field.tsx";
import { PersonChoice } from "./person-choice.tsx";
import {
  RightsAsk,
  type RightsControl,
  RightsField,
  type SetRights,
  useRights,
} from "./rights-field.tsx";
import { takenNote } from "./rights-pick.ts";
import { roleNote } from "./state-text.ts";

const NONE = "";
const AUTO_ROLE = "Подобрать по баллам";
const LEAD_LOCK = "Сначала смените лида";

/**
The auto pick names the role it holds right now, so the choice never looks like a reset.
*/
function autoLabel(role: string | null): string {
  return role === null ? AUTO_ROLE : `${AUTO_ROLE} (сейчас: ${role})`;
}

interface Draft extends CardPicks {
  readonly saveId?: string | undefined;
  readonly pending?: string | undefined;
  readonly name: string;
  readonly email: string;
  readonly productIds: string[];
  readonly jobTitleId: string;
  readonly gradeId: string;
  readonly teamId: string;
  readonly manualRole: string;
  readonly isFemale: boolean;
}

function draftOf(view: PersonView): Draft {
  return {
    name: view.name,
    email: view.email ?? NONE,
    productIds: view.products.map((item) => item.id),
    jobTitleId: view.jobTitleId ?? NONE,
    gradeId: view.gradeId ?? NONE,
    teamId: view.team?.id ?? NONE,
    manualRole: view.manualRole ?? NONE,
    isFemale: view.isFemale,
    ...startedPicks(view.ratingMode),
  };
}

function idOf(value: string): string | null {
  return value === NONE ? null : value;
}

const FIELDS = [
  "name",
  "email",
  "jobTitleId",
  "gradeId",
  "teamId",
  "manualRole",
  "isFemale",
] as const;

/**
Whether the draft says something else than the card does: the save waits for a change of its own.
*/
function isChanged(view: PersonView, draft: Draft): boolean {
  const was = draftOf(view);
  const reviewer = view.reviewerId ?? NONE;
  const isPicked =
    shownMode(view.ratingMode, draft) !== shownMode(view.ratingMode, was) ||
    shownReviewer(reviewer, draft) !== reviewer;
  return (
    isPicked ||
    FIELDS.some((key) => draft[key] !== was[key]) ||
    JSON.stringify(draft.productIds) !== JSON.stringify(was.productIds)
  );
}

/**
The reviewer the save names: the shown one where the lead rates.
*/
function reviewerOf(view: PersonView, draft: Draft): string {
  const isByLead = shownMode(view.ratingMode, draft) === RATING_MODE.withLead;
  const reviewer = view.reviewerId ?? NONE;
  return isByLead ? shownReviewer(reviewer, draft) : reviewer;
}

function editOf(view: PersonView, draft: Draft): PersonEdit {
  const isByLead = shownMode(view.ratingMode, draft) === RATING_MODE.withLead;
  return {
    ...reviewerEdit(view.reviewerId ?? NONE, draft, isByLead),
    saveId: draft.saveId,
    personId: view.personId,
    name: draft.name,
    email: draft.email,
    ...productEdit(view, draft.productIds),
    jobTitleId: idOf(draft.jobTitleId),
    gradeId: idOf(draft.gradeId),
    teamId: idOf(draft.teamId),
    manualRole: idOf(draft.manualRole),
    isFemale: draft.isFemale,
    ...modeEdit(draft),
  };
}

type BookKey = "jobTitleId" | "gradeId" | "teamId";

const BOOKS: readonly { readonly title: string; readonly key: BookKey }[] = [
  { title: "Должность", key: "jobTitleId" },
  { title: "Грейд HR", key: "gradeId" },
  { title: "Команда", key: "teamId" },
];

function itemsOf(options: PersonOptions, key: BookKey): PersonOptions["jobTitles"] {
  if (key === "jobTitleId") return options.jobTitles;
  return key === "gradeId" ? options.grades : options.teams;
}

function partOf(key: BookKey, value: string): Partial<Draft> {
  if (key === "jobTitleId") return { jobTitleId: value };
  return key === "gradeId" ? { gradeId: value } : { teamId: value };
}

interface BookProperties {
  readonly title: string;
  readonly view: PersonView;
  readonly isBusy: boolean;
  readonly value: string;
  readonly onSelect: (value: string) => void;
  readonly items: PersonOptions["jobTitles"];
  /**
  Why the choice is locked, shown and read out; empty while it is open.
  */
  readonly lock: string;
}

/**
A choice of a dictionary value: the dash for "not set", then the book in its own order.
The team of a team lead says why it is locked.
*/
function BookField(properties: BookProperties): JSX.Element {
  const { title, view, isBusy, value, onSelect, items, lock } = properties;
  return (
    <PersonChoice
      title={title}
      hint={lock === "" ? `${title}: ${view.name}` : `${title}: ${view.name}. ${lock}`}
      items={items}
      note={lock}
      isBusy={isBusy}
      value={value}
      onChange={onSelect}
    />
  );
}

/**
Something every field of the grid needs: the person, the books, whether the screen waits.
*/
interface Setting {
  readonly view: PersonView;
  readonly options: PersonOptions;
  /**
  The administrator edits their own card.
  */
  readonly isOwn: boolean;
  readonly isBusy: boolean;
}

interface RoleProperties extends Setting {
  readonly value: string;
  readonly onSelect: (value: string) => void;
}

/**
The role the administrator names by hand, or the pick of the scores where nothing is named.
*/
function RoleField({ view, options, isOwn, isBusy, value, onSelect }: RoleProperties): JSX.Element {
  const note = roleNote(view, isOwn);
  return (
    <PersonChoice
      title="Роль"
      hint={`Роль. ${note}`}
      items={options.roles.map((role) => ({ id: role, name: role }))}
      empty={autoLabel(view.role)}
      note={note}
      isBusy={isBusy}
      value={value}
      onChange={onSelect}
    />
  );
}

const MODES = RATING_MODES.map((id) => ({ id, name: RATING_MODE_NAMES[id] }));

/**
Whose marks count for the person. The own card has no such choice.
*/
function ModeField(properties: DraftProperties & Pick<Setting, "view">): JSX.Element {
  const { view, isBusy, draft, set } = properties;
  return (
    <PersonChoice
      title="Как оценивать"
      hint="Как оценивать"
      items={MODES}
      empty={null}
      note={
        shownMode(view.ratingMode, draft) === RATING_MODE.none
          ? "Оценки сохранятся и вернутся вместе с выбором."
          : ""
      }
      isBusy={isBusy}
      value={shownMode(view.ratingMode, draft)}
      onChange={(next) => {
        const mode = RATING_MODES.find((known) => known === next) ?? RATING_MODE.withLead;
        set({ pickedMode: pickMode(view.ratingMode, draft, mode) });
      }}
    />
  );
}

const SEXES: readonly { readonly id: string; readonly name: string }[] = [
  { id: "male", name: "он" },
  { id: "female", name: "она" },
];

/**
Who checks the person in the open period; the list of candidates comes with it.
*/
export interface ReviewerChoice {
  readonly people: readonly { readonly id: string; readonly name: string }[];
}

interface ReviewerProperties extends Setting {
  readonly draft: Draft;
  readonly set: (part: Partial<Draft>) => void;
  readonly reviewer: ReviewerChoice;
}

/**
The choice waits for the save of the card like the other fields, and the way back leaves it
untouched. Only a named person can take the check, so the dash keeps the one who has it.
*/
function ReviewerSetter({ view, draft, isBusy, reviewer, set }: ReviewerProperties): JSX.Element {
  return (
    <PersonChoice
      title="Проверяющий"
      hint="Проверяющий этого человека в текущей оценке"
      isBusy={isBusy}
      items={reviewer.people}
      value={shownReviewer(view.reviewerId ?? NONE, draft)}
      onChange={(value) => {
        if (value !== NONE) set(pickReviewer(view.reviewerId ?? NONE, draft, value));
      }}
    />
  );
}

interface SexProperties {
  readonly isBusy: boolean;
  readonly isFemale: boolean;
  readonly onSelect: (isFemale: boolean) => void;
}

/**
The gender that the state words of the person agree with.
*/
function SexField({ isBusy, isFemale, onSelect }: SexProperties): JSX.Element {
  return (
    <PersonChoice
      title="Обращение"
      hint="Обращение"
      items={SEXES}
      empty={null}
      isBusy={isBusy}
      value={isFemale ? "female" : "male"}
      onChange={(next) => {
        onSelect(next === "female");
      }}
    />
  );
}

interface GridProperties extends Setting {
  readonly isLeadLocked: boolean;
  readonly draft: Draft;
  readonly set: (part: Partial<Draft>) => void;
  /**
  The reviewer choice of the open check; absent when there is no check to move.
  */
  readonly reviewer?: ReviewerChoice | undefined;
  readonly rights: RightsControl;
}

/**
The three choices that come from the dictionaries: position, grade, team.
*/
function BookFields({
  view,
  options,
  isBusy,
  isLeadLocked,
  draft,
  set,
}: GridProperties): JSX.Element {
  return (
    <>
      {BOOKS.map(({ title, key }) => (
        <BookField
          key={title}
          title={title}
          view={view}
          isBusy={key === "teamId" ? isBusy || isLeadLocked : isBusy}
          value={draft[key]}
          onSelect={(value) => {
            set(partOf(key, value));
          }}
          items={itemsOf(options, key)}
          lock={key === "teamId" && isLeadLocked ? LEAD_LOCK : ""}
        />
      ))}
    </>
  );
}

type DraftProperties = Pick<GridProperties, "isBusy" | "draft" | "set">;

function WhoFields({ isBusy, draft, set }: DraftProperties): JSX.Element {
  return (
    <>
      <NameField
        title="Имя"
        name={draft.name}
        isBusy={isBusy}
        onName={(name) => {
          set({ name });
        }}
      />
      <EmailField
        email={draft.email}
        isBusy={isBusy}
        onEmail={(email) => {
          set({ email });
        }}
      />
    </>
  );
}

function ProductFields({ options, isBusy, draft, set }: GridProperties): JSX.Element {
  const ids = new Set(draft.productIds);
  function toggle(id: string): void {
    set({
      productIds: options.products
        .filter((item) => ids.has(item.id) !== (item.id === id))
        .map((item) => item.id),
    });
  }
  return (
    <fieldset className="pf-products" disabled={isBusy}>
      <legend>Продукты</legend>
      {options.products.length === 0
        ? "Добавьте продукты в справочнике"
        : options.products.map(({ id, name }) => (
            <label key={id}>
              <input
                type="checkbox"
                checked={ids.has(id)}
                onChange={() => {
                  toggle(id);
                }}
              />
              {name}
            </label>
          ))}
    </fieldset>
  );
}

/**
Who rates the person: the reviewer is asked only where the lead rates.
*/
function RatingFields(properties: GridProperties): JSX.Element {
  const { view, draft, reviewer } = properties;
  return (
    <>
      {view.ratingMode !== null && <ModeField {...properties} />}
      {reviewer !== undefined && shownMode(view.ratingMode, draft) === RATING_MODE.withLead && (
        <ReviewerSetter {...properties} reviewer={reviewer} />
      )}
    </>
  );
}

/**
All the fields of the card in one grid.
*/
function CardFields(properties: GridProperties): JSX.Element {
  const { view, isBusy, draft, set, rights } = properties;
  return (
    <div className="pf-grid">
      <WhoFields isBusy={isBusy} draft={draft} set={set} />
      <BookFields {...properties} />
      <RoleField
        {...properties}
        value={draft.manualRole}
        onSelect={(manualRole) => {
          set({ manualRole });
        }}
      />
      <RatingFields {...properties} />
      <SexField
        isBusy={isBusy}
        isFemale={draft.isFemale}
        onSelect={(isFemale) => {
          set({ isFemale });
        }}
      />
      <RightsField rights={view.rights} control={rights} isBusy={isBusy} />
      <ProductFields {...properties} />
    </div>
  );
}

export interface EditProperties {
  readonly view: PersonView;
  readonly options: PersonOptions;
  readonly isOwn: boolean;
  /**
  The person leads a team: the team field waits until another tech lead is named.
  */
  readonly isLeadLocked: boolean;
  readonly isBusy: boolean;
  /**
  The choice of who checks the open period; absent without an open check.
  */
  readonly reviewer?: ReviewerChoice | undefined;
  /**
  Both halves of the press: the card words first, then the chosen reviewer, one after another. Answers who
  the form has seen now where the card was taken and the reviewer was not.
  */
  readonly onSave: (
    edit: PersonEdit,
    reviewerId: string,
    pending?: string,
  ) => Promise<string | undefined>;
  readonly onRights: SetRights;
  readonly onCancel: () => void;
  /**
  Tells the card whether something typed is not saved yet.
  */
  readonly onDirty: (isDirty: boolean) => void;
}

function FormActions({
  isBusy,
  isDirty,
  done,
  onCancel,
}: Pick<EditProperties, "isBusy" | "onCancel"> & {
  readonly isDirty: boolean;
  readonly done: string;
}): JSX.Element {
  return (
    <div className="pf-acts">
      <button type="submit" className="btn p" disabled={isBusy || !isDirty}>
        Сохранить
      </button>
      <button type="button" className="btn" disabled={isBusy} onClick={onCancel}>
        Отмена
      </button>
      <span className="sub small" role="status">
        {done}
      </span>
    </div>
  );
}

/**
The draft of the card and its save; one's own new address is asked about before it is saved.
*/
function useDraft({ view, isOwn, isBusy, onSave, onDirty }: EditProperties) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(view));
  const [isAsking, setAsking] = useState(false);
  const set = (part: Partial<Draft>): void => {
    setAsking(false);
    // Keep a lost first reply tied to its team move even when another field changes.
    const saveId = draft.saveId ?? (globalThis.isSecureContext ? crypto.randomUUID() : undefined);
    setDraft((was) => ({ ...was, ...part, saveId, pending: undefined }));
  };
  const isDirty = draft.pending !== undefined || isChanged(view, draft);
  // LeaveAsk must hold the card in the same input turn, even on a slow device.
  useLayoutEffect(() => {
    onDirty(isDirty);
  }, [isDirty, onDirty]);
  const save = async (): Promise<void> => {
    const pending = await onSave(editOf(view, draft), reviewerOf(view, draft), draft.pending);
    if (pending !== undefined) {
      setDraft((was) => ({ ...was, ...afterCard(was, pending), pending, saveId: undefined }));
    }
  };
  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (isBusy || isAsking || !isDirty) return;
    if (isOwn && draft.email !== draftOf(view).email) setAsking(true);
    else void save();
  };
  return { draft, set, isDirty, isAsking, setAsking, save, submit };
}

interface FootProperties extends EditProperties {
  readonly form: ReturnType<typeof useDraft>;
  readonly rights: RightsControl;
}

/**
What stands under the fields: the buttons, or the open question in their place.
*/
function FormFoot(properties: FootProperties): JSX.Element {
  const { view, isBusy, onCancel, form, rights } = properties;
  const { draft, isDirty, isAsking, setAsking, save } = form;
  return (
    <div className="ask-place">
      <FormActions
        isBusy={isBusy}
        isDirty={isDirty}
        done={view.rights === null ? "" : takenNote(view.rights, rights.pick)}
        onCancel={onCancel}
      />
      <RightsAsk name={view.name} rights={view.rights} control={rights} isBusy={isBusy} />
      {isAsking && (
        <OwnEmailAsk
          email={draft.email}
          isBusy={isBusy}
          onConfirm={() => {
            void save();
          }}
          onCancel={() => {
            setAsking(false);
          }}
        />
      )}
    </div>
  );
}

/**
The card rows become fields in place; each save is one line in the journal.
The buttons stand under the fields on the left, so nothing floats over them on a phone.
The rights of an administrator go apart from the save, and their open question lets nothing be saved.
*/
export function EditForm(properties: EditProperties): JSX.Element {
  const { view, onRights } = properties;
  const form = useDraft(properties);
  const { draft, set, submit } = form;
  const rights = useRights(view, onRights);
  const change = (part: Partial<Draft>): void => {
    rights.cancel();
    set(part);
  };
  return (
    <form
      className="card pad pf-form"
      onSubmit={(event) => {
        if (rights.isAsking) event.preventDefault();
        else submit(event);
      }}
    >
      <CardFields {...properties} draft={draft} set={change} rights={rights} />
      <FormFoot {...properties} form={form} rights={rights} />
    </form>
  );
}
