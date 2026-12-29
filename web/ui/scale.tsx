"use client";

import "./scale.css";

import { type JSX, useId } from "react";

import { type Rating, RATINGS } from "../contract/sheet.ts";
import { RATING_WORDS } from "./rating-words.ts";

export interface ScaleProperties {
  /**
  Read by a screen reader as the name of the group.
  */
  readonly label: string;
  readonly value: Rating | null;
  readonly disabled: boolean;
  readonly onChange: (value: Rating) => void;
}

export function Scale({ label, value, disabled, onChange }: ScaleProperties): JSX.Element {
  const name = useId();
  return (
    <fieldset className="scale-set" disabled={disabled}>
      <legend className="sr">{label}</legend>
      <div className="scale">
        {RATINGS.map((rating) => (
          <label key={rating} className="mark">
            <input
              type="radio"
              name={name}
              checked={value === rating}
              onChange={() => {
                onChange(rating);
              }}
            />
            {rating}
            <small>{RATING_WORDS[rating]}</small>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
