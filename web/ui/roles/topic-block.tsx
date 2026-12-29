"use client";

import "./roles.css";

import { type JSX, useState } from "react";

import type { RoleView, RoleViewTopic } from "../../contract/catalog.ts";
import { NameField } from "../admin/team-fields.tsx";
import type { ScreenActions } from "../admin/use-screen-actions.ts";
import { AskLine } from "../shell/ask-line.tsx";
import { createSkill } from "./actions.ts";
import type { SkillRow } from "./model.ts";
import {
  askChoice,
  editChoice,
  needNote,
  NO_ROW,
  type RowChoice,
  skillNames,
  skillProblem,
} from "./model.ts";
import { SkillRowView } from "./skill-row.tsx";

interface HeadProperties {
  readonly topic: RoleViewTopic;
  readonly open: boolean;
  readonly onToggle: () => void;
}

/**
The closed topic says what it holds: its name, how many marks the role asks for, its hint.
*/
function TopicHead({ topic, open, onToggle }: HeadProperties): JSX.Element {
  return (
    <h3>
      <button type="button" className="rl-tphead" aria-expanded={open} onClick={onToggle}>
        <span className="rl-tpname">{topic.name}</span>
        <span className="rl-tpnum">{needNote(topic)}</span>
        <span className="rl-arr" aria-hidden="true" />
        {topic.about !== "" && <small className="rl-tpabout">{topic.about}</small>}
      </button>
    </h3>
  );
}

interface AddProperties {
  readonly topic: Pick<RoleViewTopic, "id">;
  readonly taken: readonly string[];
  readonly control: ScreenActions;
  readonly onDone: () => void;
}

function useAddDraft({ topic, taken, control, onDone }: AddProperties) {
  const [name, setName] = useState("");
  const [ask, setAsk] = useState("");
  const add = async (): Promise<void> => {
    const problem = skillProblem(name, taken);
    if (problem !== "") {
      setAsk(problem);
      return;
    }
    if (await createSkill(control, topic.id, name)) onDone();
  };
  return { name, ask, setName, add };
}

/**
The name asked under the open topic; the topic stays open after the skill appears.
*/
export function SkillAddForm(properties: AddProperties): JSX.Element {
  const { control, onDone } = properties;
  const draft = useAddDraft(properties);
  return (
    <div className="rl-form rl-form-new">
      <NameField
        title="Название навыка"
        name={draft.name}
        isBusy={control.busy}
        onName={draft.setName}
      />
      <div className="rl-form-acts">
        <button
          type="button"
          className="btn p"
          disabled={control.busy}
          onClick={() => {
            void draft.add();
          }}
        >
          Добавить
        </button>
        <button type="button" disabled={control.busy} onClick={onDone}>
          Отмена
        </button>
      </div>
      <AskLine text={draft.ask} className="rl-ask" />
    </div>
  );
}

interface BulkProperties {
  readonly adding: boolean;
  readonly control: ScreenActions;
  readonly onAdd: () => void;
}

/**
The only bulk action of a topic: the link that opens the name field.
*/
export function TopicBulk({ adding, control, onAdd }: BulkProperties): JSX.Element | null {
  if (adding) return null;
  return (
    <div className="rl-tbulk">
      <button type="button" className="link" disabled={control.busy} onClick={onAdd}>
        + Добавить навык
      </button>
    </div>
  );
}

interface BlockProperties {
  readonly view: RoleView;
  readonly topic: RoleViewTopic;
  readonly names: readonly (string | undefined)[];
  readonly control: ScreenActions;
}

/**
What is going on inside one topic: is it open, is a name being added, which row edits.
*/
export interface Inside extends RowState {
  readonly open: boolean;
  readonly wasOpened: boolean;
  readonly adding: boolean;
  readonly toggle: () => void;
  readonly openAdd: () => void;
  readonly closeAdd: () => void;
}

/**
One row of a topic answers the click: the edit opens, the delete ask opens, the old closes.
*/
interface RowState {
  readonly editing: string;
  readonly confirming: string;
  readonly edit: (skillId: string) => void;
  readonly confirm: (skillId: string) => void;
  readonly clear: () => void;
}

function useRowState(): RowState {
  const [choice, setChoice] = useState<RowChoice>(NO_ROW);
  return {
    editing: choice.editing,
    confirming: choice.confirming,
    edit: (skillId) => {
      setChoice(editChoice(skillId));
    },
    confirm: (skillId) => {
      setChoice(askChoice(skillId));
    },
    clear: () => {
      setChoice(NO_ROW);
    },
  };
}

export function useInside({ isKept = false } = {}): Inside {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [wasOpened, setOpened] = useState(false);
  const rows = useRowState();
  return {
    ...rows,
    open,
    wasOpened,
    adding,
    toggle: () => {
      setOpen(!open);
      setOpened(true);
      // A fold that stays mounted keeps the open form with what is typed in it.
      // A delete question is not text to keep.
      if (!isKept || rows.confirming !== "") rows.clear();
    },
    openAdd: () => {
      setAdding(true);
    },
    closeAdd: () => {
      setAdding(false);
    },
  };
}

interface PlaceProperties {
  readonly skill: SkillRow;
  readonly topic: RoleViewTopic;
  readonly view: RoleView;
  readonly names: readonly (string | undefined)[];
  readonly control: ScreenActions;
  readonly taken: readonly string[];
  readonly inside: Inside;
}

/**
The pencil and the basket of one skill.
*/
export function skillSteps(
  inside: Inside,
  skillId: string,
): { readonly onEdit: () => void; readonly onConfirm: () => void } {
  return {
    onEdit: () => {
      inside.edit(skillId);
    },
    onConfirm: () => {
      inside.confirm(skillId);
    },
  };
}

/**
One skill in its place: the row, or the form that rewrote it.
*/
function RowPlace(properties: PlaceProperties): JSX.Element {
  const { skill, topic, view, names, control, taken, inside } = properties;
  return (
    <SkillRowView
      skill={skill}
      topicId={topic.id}
      topics={view.topics}
      taken={taken.filter((name) => name !== skill.name)}
      roleId={view.id}
      names={names}
      control={control}
      isEditing={inside.editing === skill.id}
      isConfirming={inside.confirming === skill.id}
      onDone={inside.clear}
      {...skillSteps(inside, skill.id)}
    />
  );
}

/**
The skills of a topic, each in its row with the marks, edit and delete on the spot.
*/
function TopicSkills(properties: BlockProperties & { readonly inside: Inside }): JSX.Element {
  const { view, topic, names, control, inside } = properties;
  const taken = skillNames(view);
  if (inside.adding) {
    return <SkillAddForm topic={topic} taken={taken} control={control} onDone={inside.closeAdd} />;
  }
  return (
    <>
      <TopicBulk adding={inside.adding} control={control} onAdd={inside.openAdd} />
      {topic.skills.map((skill) => (
        <RowPlace
          key={skill.id}
          skill={skill}
          topic={topic}
          view={view}
          names={names}
          control={control}
          taken={taken}
          inside={inside}
        />
      ))}
    </>
  );
}

/**
One topic: opens on its head, holds the skills, their marks and the way to add one.
*/
export function TopicBlock(properties: BlockProperties): JSX.Element {
  const { topic } = properties;
  const inside = useInside({ isKept: true });
  return (
    <section className={`rl-tp${inside.open ? " rl-open" : ""}`}>
      <TopicHead topic={topic} open={inside.open} onToggle={inside.toggle} />
      {inside.wasOpened && (
        <div className="rl-tbody" hidden={!inside.open}>
          <TopicSkills {...properties} inside={inside} />
        </div>
      )}
    </section>
  );
}
