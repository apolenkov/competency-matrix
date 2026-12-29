"use client";

import "../roles/roles.css";

import { type JSX, useId, useState } from "react";

import type {
  DecisionActions,
  NamedOption,
  Promotion,
  Suggestion,
  SuggestionQueue,
} from "../../contract/personal.ts";
import { ChoiceField } from "../admin/team-fields.tsx";
import { AskLine } from "../shell/ask-line.tsx";
import { FormFoot, SkillWords, useRequest } from "./controls.tsx";
import { NEEDED_MARKS, NO_PLAN, placeOf, type Plan, withRole } from "./model.ts";

interface PlanProperties {
  readonly plan: Plan;
  readonly onPlan: (plan: Plan) => void;
}

interface RolesProperties extends PlanProperties {
  readonly roles: readonly NamedOption[];
}

function RoleBoxes({ roles, plan, onPlan }: RolesProperties): JSX.Element {
  return (
    <fieldset>
      <legend>Роли</legend>
      <div className="personal-roles">
        {roles.map((role) => (
          <label key={role.id} className="personal-role">
            <input
              type="checkbox"
              checked={plan.roleIds.has(role.id)}
              onChange={(event) => {
                onPlan(withRole(plan, role.id, event.target.checked));
              }}
            />
            {role.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
The needed mark on the buttons that a role has for it.
*/
function NeedScale({ plan, onPlan }: PlanProperties): JSX.Element {
  const title = useId();
  return (
    <div className="personal-need">
      <span id={title}>Нужная оценка</span>
      <div className="rl-marks" role="group" aria-labelledby={title}>
        {NEEDED_MARKS.map((need) => (
          <button
            key={need}
            type="button"
            aria-pressed={plan.need === need}
            onClick={() => {
              onPlan({ ...plan, need });
            }}
          >
            {need}
          </button>
        ))}
      </div>
    </div>
  );
}

interface TopicProperties extends PlanProperties {
  readonly topics: readonly NamedOption[];
}

function TopicChoice({ topics, plan, onPlan }: TopicProperties): JSX.Element {
  return (
    <ChoiceField
      title="Тема"
      hint="Тема навыка"
      isBusy={false}
      value={plan.topicId}
      onChange={(topicId) => {
        onPlan({ ...plan, topicId });
      }}
    >
      <option value="">Выберите тему</option>
      {topics.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </ChoiceField>
  );
}

type Options = Pick<SuggestionQueue, "topics" | "roles">;

interface PlaceProperties extends Options {
  readonly onPlace: (place: Promotion) => void;
  readonly onCancel: () => void;
}

/**
Where the skill goes in the catalogue: the topic, the roles and the mark they need.
*/
function PlaceForm({ topics, roles, onPlace, onCancel }: PlaceProperties): JSX.Element {
  const [plan, setPlan] = useState(NO_PLAN);
  const place = placeOf(plan);
  const lack = typeof place === "string" ? place : "";
  return (
    <form
      className="personal-edit"
      onSubmit={(event) => {
        event.preventDefault();
        if (typeof place !== "string") onPlace(place);
      }}
    >
      <TopicChoice topics={topics} plan={plan} onPlan={setPlan} />
      <RoleBoxes roles={roles} plan={plan} onPlan={setPlan} />
      <NeedScale plan={plan} onPlan={setPlan} />
      <FormFoot deed="Сделать общим" isReady={lack === ""} lack={lack} onCancel={onCancel} />
    </form>
  );
}

interface OfferProperties extends Options, DecisionActions {
  readonly skill: Suggestion;
}

function OfferWords({ skill }: Pick<OfferProperties, "skill">): JSX.Element {
  const { author, similar } = skill;
  const facts = similar === 0 ? [author] : [author, `Похожих навыков: ${String(similar)}`];
  return (
    <SkillWords of={skill}>
      <p className="small">{facts.join(" · ")}</p>
    </SkillWords>
  );
}

interface WaysProperties {
  readonly onPlace: () => void;
  readonly onKeep: () => void;
}

function OfferWays({ onPlace, onKeep }: WaysProperties): JSX.Element {
  return (
    <>
      <button type="button" className="btn" onClick={onPlace}>
        Сделать общим
      </button>
      <button type="button" className="btn" onClick={onKeep}>
        Оставить личным
      </button>
    </>
  );
}

function useOffer({ skill, promote, keepPersonal }: OfferProperties) {
  const [isPlacing, setPlacing] = useState(false);
  const { didSend, forget, isRunning, refusal } = useRequest();
  return {
    isPlacing,
    isRunning,
    refusal,
    start: (): void => {
      setPlacing(true);
    },
    cancel: (): void => {
      forget();
      setPlacing(false);
    },
    place: (place: Promotion): void => {
      void didSend(() => promote(skill, place));
    },
    keep: (): void => {
      void didSend(() => keepPersonal(skill));
    },
  };
}

/**
One proposal. After a decision it goes out of the queue; after a refusal it stays as it was, form and all.
*/
function Offer(properties: OfferProperties): JSX.Element {
  const { skill, topics, roles } = properties;
  const { isPlacing, isRunning, refusal, start, cancel, place, keep } = useOffer(properties);
  return (
    <fieldset className="personal-offer" disabled={isRunning}>
      <div className="personal-acts">
        <OfferWords skill={skill} />
        {!isPlacing && <OfferWays onPlace={start} onKeep={keep} />}
      </div>
      {isPlacing && <PlaceForm topics={topics} roles={roles} onPlace={place} onCancel={cancel} />}
      <AskLine text={refusal} className="personal-refusal" />
    </fieldset>
  );
}

export type SuggestionsProperties = SuggestionQueue & DecisionActions;

/**
The queue under the roles; its place is seen even while nobody has offered a skill.
*/
export function Suggestions(properties: SuggestionsProperties): JSX.Element {
  const { suggestions, ...rest } = properties;
  return (
    <section className="card personal">
      <header className="personal-head">
        <div>
          <h2>Предложили сотрудники</h2>
          <p className="sub small">
            {suggestions.length === 0
              ? "Пока ничего. Здесь появятся навыки, которые люди добавят в свой лист."
              : "Общий навык появится со следующей оценки."}
          </p>
        </div>
      </header>
      {suggestions.map((skill) => (
        <Offer key={skill.id} skill={skill} {...rest} />
      ))}
    </section>
  );
}
