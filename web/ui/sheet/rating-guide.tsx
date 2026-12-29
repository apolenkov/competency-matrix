"use client";

import "./rating-guide.css";

import { type JSX, useId, useState } from "react";

import { type Rating, RATINGS } from "../../contract/sheet.ts";
import { LEVEL_NAMES } from "./model.ts";

const MEANINGS: Readonly<Record<Rating, string>> = {
  0: LEVEL_NAMES[0],
  1: "Делаю с помощью",
  2: "Делаю сам",
  3: "Решаю сложные задачи и учу других",
};

export function RatingGuide(): JSX.Element {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="rating-guide">
      <button
        type="button"
        className="link"
        aria-controls={id}
        aria-expanded={expanded}
        onClick={() => {
          setExpanded(!expanded);
        }}
      >
        Что значат 0–3
      </button>
      <ul id={id} aria-label="Шкала оценки">
        {RATINGS.map((value) => (
          <li key={value}>
            <b>{value}</b> · {MEANINGS[value]}
          </li>
        ))}
      </ul>
    </div>
  );
}
