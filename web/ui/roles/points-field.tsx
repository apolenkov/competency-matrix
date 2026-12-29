"use client";

import { type JSX, useState } from "react";

import type { ScreenActions } from "../admin/use-screen-actions.ts";
import { setPoints } from "./actions.ts";
import { pointsOf, pointWord, type SkillRow } from "./model.ts";

interface PointsSave extends PointsProperties {
  readonly typed: string;
  readonly reset: () => void;
  readonly field: HTMLInputElement;
}

/**
Saves a new right number; anything else, and a refusal, brings the confirmed points back.
*/
async function savePoints({ skill, roleId, control, typed, reset, field }: PointsSave) {
  const points = pointsOf(typed);
  const isNew = points !== null && points !== skill.points;
  if (isNew && (await setPoints(control, { roleId, skillId: skill.id, points }))) return;
  reset();
  if (isNew) showReason(field);
}

interface PointsProperties {
  readonly skill: SkillRow;
  readonly roleId: string;
  readonly control: ScreenActions;
}

/**
The reason stands at the head of the screen, which may be far above the field.
*/
function showReason(field: HTMLInputElement): void {
  field.closest("main")?.querySelector('[role="alert"]')?.scrollIntoView({ block: "nearest" });
}

/**
The points of a skill out of 1000. Enter or leaving the field saves them, Escape and a wrong number
bring the old ones back, as does a refusal to save.
*/
export function PointsField({ skill, roleId, control }: PointsProperties): JSX.Element {
  const [typed, setTyped] = useState(String(skill.points));
  const reset = (): void => {
    setTyped(String(skill.points));
  };
  return (
    <label className="rl-points">
      <input
        className="ad-input"
        inputMode="numeric"
        aria-label={`Баллы: ${skill.name}`}
        value={typed}
        disabled={control.busy}
        onChange={(event) => {
          setTyped(event.target.value);
        }}
        onBlur={(event) => {
          const field = event.currentTarget;
          void savePoints({ skill, roleId, control, typed, reset, field });
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          else if (event.key === "Escape") reset();
        }}
      />
      <span>{pointWord(pointsOf(typed) ?? 0)}</span>
    </label>
  );
}
