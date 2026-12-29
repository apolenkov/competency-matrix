"use client";

import "./roles.css";

import { type JSX, useState } from "react";

import type { CatalogSkill } from "../../contract/catalog.ts";
import type { DictionaryRow } from "../../contract/dictionaries.ts";
import type { ScreenActions } from "../admin/use-screen-actions.ts";
import { DeleteConfirm } from "../shell/confirm-line.tsx";
import { dropSkill } from "./actions.ts";
import { skillDeleteAsk } from "./model.ts";
import { SkillEdit, SkillIcons } from "./skill-row.tsx";
import { type Inside, SkillAddForm, skillSteps, TopicBulk, useInside } from "./topic-block.tsx";

export interface TopicSkillsProperties {
  readonly topic: DictionaryRow;
  readonly topics: readonly DictionaryRow[];
  readonly skills: readonly CatalogSkill[];
  readonly control: ScreenActions;
}

interface PlaceProperties extends TopicSkillsProperties {
  readonly skill: CatalogSkill;
  readonly inside: Inside;
}

function SkillLine({ skill, control, inside }: PlaceProperties): JSX.Element {
  return (
    <div className="rl-sk">
      <span className="rl-nm">
        {skill.name}
        {skill.about !== "" && <small>{skill.about}</small>}
      </span>
      <SkillIcons skill={skill} isBusy={control.busy} {...skillSteps(inside, skill.id)} />
    </div>
  );
}

/**
One skill of the topic: its name and hint with the pencil and the basket, or the form in its place.
*/
function SkillPlace(properties: PlaceProperties): JSX.Element {
  const { skill, topic, topics, skills, control, inside } = properties;
  if (inside.editing === skill.id) {
    const taken = skills.filter(({ id }) => id !== skill.id).map(({ name }) => name);
    const edit = { skill, topicId: topic.id, topics, taken, control };
    return <SkillEdit {...edit} onDone={inside.clear} />;
  }
  return (
    <div className="ask-place">
      <SkillLine {...properties} />
      {inside.confirming === skill.id && (
        <DeleteConfirm
          ask={skillDeleteAsk(skill.name)}
          isBusy={control.busy}
          drop={() => dropSkill(control, skill.id)}
          onCancel={inside.clear}
        />
      )}
    </div>
  );
}

function SkillsBody(properties: TopicSkillsProperties & { readonly inside: Inside }): JSX.Element {
  const { topic, skills, control, inside } = properties;
  if (inside.adding) {
    const taken = skills.map(({ name }) => name);
    return <SkillAddForm topic={topic} taken={taken} control={control} onDone={inside.closeAdd} />;
  }
  return (
    <>
      <TopicBulk adding={false} control={control} onAdd={inside.openAdd} />
      {skills
        .filter(({ stageId }) => stageId === topic.id)
        .map((skill) => (
          <SkillPlace key={skill.id} {...properties} skill={skill} />
        ))}
    </>
  );
}

/**
The skills of one topic, unfolded under its line: every one is renamed, moved, deleted or added here.
Folding hides them and keeps whatever is typed.
*/
export function TopicSkills(properties: TopicSkillsProperties): JSX.Element {
  const inside = useInside({ isKept: true });
  const [wasOpened, setOpened] = useState(false);
  return (
    <div className="dg-inside">
      <button
        type="button"
        className="btn dg-open"
        aria-expanded={inside.open}
        aria-label={`Навыки темы: ${properties.topic.name}`}
        onClick={() => {
          setOpened(true);
          inside.toggle();
        }}
      >
        {inside.open ? "Скрыть навыки" : "Показать и изменить навыки"}
        <span className="dg-arr" aria-hidden="true" />
      </button>
      {wasOpened && (
        <div className="dg-skills" hidden={!inside.open}>
          <h4>Навыки темы «{properties.topic.name}»</h4>
          <SkillsBody {...properties} inside={inside} />
        </div>
      )}
    </div>
  );
}
