"use client";

import "./personal.css";

import { type JSX, type ReactNode, useState } from "react";

import { type Rating, RATINGS } from "../../contract/sheet.ts";
import { LEVEL_NAMES, LEVEL_SHORT } from "../sheet/model.ts";

export interface Request {
  readonly isRunning: boolean;
  /**
  The words of the last refusal; empty after a success and before the first request.
  */
  readonly refusal: string;
  /**
  Tells whether the server has accepted the work.
  */
  readonly didSend: (work: () => Promise<void>) => Promise<boolean>;
  readonly forget: () => void;
}

/**
The requests of one block: while one is on its way the block is closed, and a refusal stays until the next.
*/
export function useRequest(): Request {
  const [isRunning, setRunning] = useState(false);
  const [refusal, setRefusal] = useState("");
  const forget = (): void => {
    setRefusal("");
  };
  const didSend = async (work: () => Promise<void>): Promise<boolean> => {
    forget();
    setRunning(true);
    try {
      await work();
      return true;
    } catch (error) {
      setRefusal(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setRunning(false);
    }
  };
  return { isRunning, refusal, didSend, forget };
}

interface AxisProperties {
  readonly label: string;
  readonly value: Rating | null;
  readonly isLocked?: boolean;
  readonly onPick: (value: Rating) => void;
}

/**
The four steps of the sheet for a skill outside it. The group has no box of its own: inside a `.row` every
button takes a column of the sheet.
*/
export function OwnAxis({ label, value, isLocked, onPick }: AxisProperties): JSX.Element {
  return (
    <div className="personal-marks" role="group" aria-label={label}>
      {RATINGS.map((step) => (
        <button
          key={step}
          type="button"
          className={`k v${String(step)}`}
          title={LEVEL_NAMES[step]}
          aria-pressed={step === value}
          disabled={isLocked}
          onClick={() => {
            if (step !== value) onPick(step);
          }}
        >
          {LEVEL_SHORT[step]}
        </button>
      ))}
    </div>
  );
}

interface WordsProperties {
  readonly of: { readonly name: string; readonly about: string };
  readonly children: ReactNode;
}

/**
The name of a skill, its explanation when there is one, and what the screen adds under them.
*/
export function SkillWords({ of: { name, about }, children }: WordsProperties): JSX.Element {
  return (
    <div className="personal-name">
      <strong>{name}</strong>
      {about !== "" && <p className="sub small">{about}</p>}
      {children}
    </div>
  );
}

interface EndProperties {
  readonly deed: string;
  /**
  What the form still waits for, said beside its closed button; may be empty.
  */
  readonly lack: string;
  readonly isReady: boolean;
  readonly onCancel: () => void;
}

export function FormFoot({ deed, lack, isReady, onCancel }: EndProperties): JSX.Element {
  return (
    <div className="personal-acts">
      <button type="submit" className="btn p" disabled={!isReady}>
        {deed}
      </button>
      <button type="button" className="btn" onClick={onCancel}>
        Отмена
      </button>
      {lack !== "" && <span className="sub small">{lack}</span>}
    </div>
  );
}
