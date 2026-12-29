"use client";

import "./roles.css";

import { type JSX, useState } from "react";

import type { RoleViewTopic } from "../../contract/catalog.ts";
import { type Rating, RATINGS } from "../../contract/sheet.ts";
import { NameField } from "../admin/team-fields.tsx";
import type { ScreenActions } from "../admin/use-screen-actions.ts";
import { PersonChoice } from "../person/person-choice.tsx";
import { ActionIcon } from "../shell/action-icon.tsx";
import { AskLine } from "../shell/ask-line.tsx";
import { DeleteConfirm } from "../shell/confirm-line.tsx";
import { SaveBar } from "../shell/save-bar.tsx";
import { dropSkill, saveSkill, setNeed } from "./actions.ts";
import { markTitle, skillDeleteAsk, skillProblem, type SkillRow } from "./model.ts";
import { PointsField } from "./points-field.tsx";

interface MarksProperties {
  readonly skill: SkillRow;
  readonly roleId: string;
  readonly names: readonly (string | undefined)[];
  readonly control: ScreenActions;
}

/**
The needed mark of the skill: one button per step of the scale, the lit one asked by the role.
*/
function NeedMarks({ skill, roleId, names, control }: MarksProperties): JSX.Element {
  const pick = (need: Rating): void => {
    if (need !== skill.need && !control.busy) {
      void setNeed(control, { roleId, skillId: skill.id, need });
    }
  };
  return (
    <span className="rl-marks" role="group" aria-label={`Нужная оценка: ${skill.name}`}>
      {RATINGS.map((value) => (
        <button
          key={value}
          type="button"
          disabled={control.busy}
          aria-pressed={value === skill.need}
          title={markTitle(value, names)}
          onClick={() => {
            pick(value);
          }}
        >
          {String(value)}
        </button>
      ))}
    </span>
  );
}

export interface EditProperties {
  readonly skill: Pick<SkillRow, "id" | "name" | "about">;
  readonly topicId: string;
  readonly topics: readonly Pick<RoleViewTopic, "id" | "name">[];
  readonly taken: readonly string[];
  readonly control: ScreenActions;
  readonly onDone: () => void;
}

/**
What the edit of a skill edits: the three fields of the server's saveSkill.
*/
function useSkillDraft({ skill, topicId, topics, taken, control, onDone }: EditProperties) {
  const [name, setName] = useState(skill.name);
  const [about, setAbout] = useState(skill.about);
  const [stageId, setStageId] = useState(topics.some(({ id }) => id === topicId) ? topicId : "");
  const [ask, setAsk] = useState("");
  const save = async (): Promise<void> => {
    const problem = skillProblem(name, taken);
    if (problem !== "") {
      setAsk(problem);
      return;
    }
    if (await saveSkill(control, { skillId: skill.id, name, about, stageId })) onDone();
  };
  return { name, about, stageId, ask, busy: control.busy, setName, setAbout, setStageId, save };
}

/**
The fields of a skill: its name, hint and topic.
*/
function SkillFields(properties: {
  readonly draft: ReturnType<typeof useSkillDraft>;
  readonly topics: EditProperties["topics"];
}): JSX.Element {
  const { draft, topics } = properties;
  return (
    <div className="rl-form">
      <NameField title="Название" name={draft.name} isBusy={draft.busy} onName={draft.setName} />
      <NameField title="Пояснение" name={draft.about} isBusy={draft.busy} onName={draft.setAbout} />
      <PersonChoice
        title="Тема"
        hint={`Тема навыка: ${draft.name}`}
        items={topics}
        empty={null}
        isBusy={draft.busy}
        value={draft.stageId}
        onChange={draft.setStageId}
      />
    </div>
  );
}

/**
The skill being edited in place: the fields of the row, saved from the bar below.
*/
export function SkillEdit(properties: EditProperties): JSX.Element {
  const { topics, control, onDone } = properties;
  const draft = useSkillDraft(properties);
  return (
    <div className="rl-edit">
      <SkillFields draft={draft} topics={topics} />
      <AskLine text={draft.ask} className="rl-ask" />
      <SaveBar
        what="Правка навыка"
        isBusy={control.busy}
        onSave={() => {
          void draft.save();
        }}
        onCancel={onDone}
      />
    </div>
  );
}

interface RowProperties extends EditProperties {
  readonly skill: SkillRow;
  readonly roleId: string;
  readonly names: readonly (string | undefined)[];
  readonly isEditing: boolean;
  readonly isConfirming: boolean;
  readonly onEdit: () => void;
  readonly onConfirm: () => void;
}

/**
The icons of a skill that is not being edited.
*/
export function SkillIcons({
  skill,
  isBusy,
  onEdit,
  onConfirm,
}: {
  readonly skill: Pick<SkillRow, "name">;
  readonly isBusy: boolean;
  readonly onEdit: () => void;
  readonly onConfirm: () => void;
}): JSX.Element {
  return (
    <span className="rl-sk-acts">
      <ActionIcon
        icon="edit"
        label={`Изменить навык «${skill.name}»`}
        isBusy={isBusy}
        onClick={onEdit}
      />
      <ActionIcon
        icon="delete"
        label={`Удалить навык «${skill.name}»`}
        isBusy={isBusy}
        onClick={onConfirm}
      />
    </span>
  );
}

/**
One skill: its name and hint, the needed mark, the pencil and the basket; the question
about the delete lies over them.
*/
export function SkillRowView(properties: RowProperties): JSX.Element {
  const { skill, roleId, names, control, isEditing, isConfirming } = properties;
  if (isEditing) return <SkillEdit {...properties} />;
  return (
    <div className="ask-place">
      <div className="rl-sk">
        <span className="rl-nm">
          {skill.name}
          {skill.about !== "" && <small>{skill.about}</small>}
          {skill.need > 0 && !skill.isScored && <small>в балл не входит</small>}
        </span>
        {skill.need > 0 && (
          // New points from the server start the field over.
          <PointsField key={skill.points} skill={skill} roleId={roleId} control={control} />
        )}
        <NeedMarks skill={skill} roleId={roleId} names={names} control={control} />
        <SkillIcons {...properties} isBusy={control.busy} />
      </div>
      {isConfirming && (
        <DeleteConfirm
          ask={skillDeleteAsk(skill.name)}
          isBusy={control.busy}
          drop={() => dropSkill(control, skill.id)}
          onCancel={properties.onDone}
        />
      )}
    </div>
  );
}
