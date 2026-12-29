import "./role-reasons.css";

import { type JSX, type RefObject, useEffect, useId, useRef, useState } from "react";

import type { SkillReason, TopicReason } from "../../../src/logic/review/role-reasons.ts";
import type { ComparedRole, RatingsView } from "../../contract/admin.ts";
import { RATING_WORDS } from "../rating-words.ts";
import {
  gainedText,
  type Leader,
  levelNote,
  levelWord,
  markWord,
  missingText,
  mostGained,
  mostMissing,
  percentText,
  rolesInOrder,
  topicBar,
  topicText,
} from "./role-reasons-model.ts";

const NOTE = "sub small";

function SkillLine({ skill }: { readonly skill: SkillReason }): JSX.Element {
  return (
    <li className={skill.mark === null ? "rr-skill blank" : "rr-skill"}>
      <b>{skill.name}</b>
      <span>{markWord(skill.mark, RATING_WORDS)}</span>
      <span className="rr-num">{gainedText(skill)}</span>
      <span className="rr-num rr-lack">{missingText(skill)}</span>
    </li>
  );
}

function TopicLine({
  topic,
  topics,
}: {
  readonly topic: TopicReason;
  readonly topics: readonly TopicReason[];
}): JSX.Element {
  const { track, fill } = topicBar(topic, topics);
  return (
    <details className="rr-topic">
      <summary>
        <span className="rr-name">{topic.topic}</span>
        <span className="rr-bar" aria-hidden="true">
          <span style={{ width: `${track}%` }}>
            <i style={{ width: `${fill}%` }} />
          </span>
        </span>
        <span className="rr-num">{topicText(topic)}</span>
      </summary>
      <ul>
        {topic.skills.map((skill) => (
          <SkillLine key={skill.id} skill={skill} />
        ))}
      </ul>
    </details>
  );
}

function Leaders({
  title,
  skills,
  empty,
}: {
  readonly title: string;
  readonly skills: readonly Leader[];
  readonly empty: string;
}): JSX.Element {
  return (
    <div>
      <p>{title}</p>
      {skills.length === 0 ? (
        <p className="sub">{empty}</p>
      ) : (
        <ul>
          {skills.map(({ id, name, share }) => (
            <li key={id}>
              <span>{name}</span>
              <b>{share}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Reasons({ topics }: { readonly topics: readonly TopicReason[] }): JSX.Element {
  if (topics.length === 0) return <p className="sub">У роли нет навыков с весом.</p>;
  return (
    <>
      <div className="rr-leaders">
        <Leaders title="Больше всего дали" skills={mostGained(topics)} empty="Пока ничего" />
        <Leaders
          title="Больше всего не хватает"
          skills={mostMissing(topics)}
          empty="Ничего, все навыки на высшей оценке"
        />
      </div>
      <div className="rr-topics">
        {topics.map((topic) => (
          <TopicLine key={topic.topic} topic={topic} topics={topics} />
        ))}
      </div>
      <p className={NOTE}>Сумма тем равна проценту роли. Из двух оценок считается меньшая.</p>
    </>
  );
}

interface RoleItemProperties {
  readonly score: ComparedRole;
  readonly current: boolean;
  readonly open: boolean;
  readonly onToggle: () => void;
}

/**
The line of the role itself: the name, the bar, the percent and the level.
*/
function RoleWords({ score }: { readonly score: ComparedRole }): JSX.Element {
  const note = levelNote(score);
  return (
    <>
      <span>
        {score.roleName}
        {note !== "" && <small> · {note}</small>}
      </span>
      <span className="al-bar">
        <i style={{ width: `${score.percentage ?? 0}%` }} />
      </span>
      <b className="al-num">{percentText(score)}</b>
      <span className="al-role-l">{levelWord(score)}</span>
    </>
  );
}

/**
Another role closes above the pressed one and pulls it up.
*/
function useRowInSight(isOpen: boolean): RefObject<HTMLButtonElement | null> {
  const row = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!isOpen || row.current === null) return;
    row.current.scrollIntoView({ block: "nearest" });
  }, [isOpen]);
  return row;
}

function RoleItem({ score, current, open, onToggle }: RoleItemProperties): JSX.Element {
  const panel = useId();
  const row = useRowInSight(open);
  return (
    <>
      <button
        ref={row}
        type="button"
        className={current ? "al-role own" : "al-role"}
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        onClick={onToggle}
      >
        <RoleWords score={score} />
      </button>
      {open && (
        <div
          id={panel}
          className="rr-panel"
          role="group"
          aria-label={`Почему такой процент: ${score.roleName}`}
        >
          <Reasons topics={score.reasons} />
        </div>
      )}
    </>
  );
}

function RoleList({
  roles,
  ownRole,
}: {
  readonly roles: readonly ComparedRole[];
  readonly ownRole: string;
}): JSX.Element {
  // All closed at first: the whole list of roles with their percent is what the screen opens with.
  const [opened, setOpened] = useState<string | null>(null);
  return (
    <>
      {roles.map((score) => {
        const isOpen = score.roleName === opened;
        return (
          <RoleItem
            key={score.roleName}
            score={score}
            current={score.roleName === ownRole}
            open={isOpen}
            onToggle={() => {
              setOpened(isOpen ? null : score.roleName);
            }}
          />
        );
      })}
    </>
  );
}

/**
The roles by their percent, the strongest first; a press on a role tells what its percent is made of.
*/
export function RoleScoresBlock({
  view,
  ownRole,
  pending = "Оценок ещё нет, и считать нечего.",
}: {
  readonly view: RatingsView;
  readonly ownRole: string;
  readonly pending: string | undefined;
}): JSX.Element {
  const roles = rolesInOrder(view.roleScores, ownRole);
  return (
    <div className="al-roles">
      <h3 className="al-roles-h">Какие роли подходят</h3>
      {roles.length === 0 ? (
        <p className="sub">{pending}</p>
      ) : (
        <>
          <p className={NOTE}>Нажмите на роль, чтобы увидеть, почему такой процент.</p>
          <RoleList key={view.reviewId} roles={roles} ownRole={ownRole} />
        </>
      )}
      <p className={NOTE}>
        100 % — все навыки роли на высшей оценке. «Не всё оценено» — часть навыков роли без ответа
        или у главного навыка нет оценки числом от лида, с минимумом роль пока не сравниваем. «Не
        оценено» — ответов по роли нет.
      </p>
    </div>
  );
}
