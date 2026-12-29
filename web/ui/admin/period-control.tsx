"use client";

import "../shell/shell.css";
import "./period-control.css";

import Link from "next/link";
import { type JSX, useState } from "react";

import type { AdminSheet } from "../../contract/admin.ts";
import { ConfirmLine } from "../shell/confirm-line.tsx";
import { CheckpointLine } from "./checkpoint-line.tsx";
import { analysisHref } from "./model.ts";
import { Problem } from "./problem.tsx";
import { type ScreenActions, useScreenActions } from "./use-screen-actions.ts";
import { closingAsk } from "./waiting-people.ts";

type Period = Pick<NonNullable<AdminSheet["period"]>, "id" | "checkpoint">;

const SUM_UP = "Подвести итоги";

interface ActProperties {
  readonly control: ScreenActions;
}

interface SumUpProperties extends ActProperties {
  readonly waiting: readonly string[];
  readonly period: Period;
}

function Checkpoint({ period, control }: Pick<SumUpProperties, "period" | "control">): JSX.Element {
  const onSave = (): void => {
    void control.didAct((api) => api.checkpointPeriod.mutate({ periodId: period.id }));
  };
  const values = period.checkpoint ?? { at: null, count: 0, incomplete: 0 };
  return <CheckpointLine busy={control.busy} {...values} onSave={onSave} />;
}

/**
Sums up the results: one question in the place of the button, because after it nothing in the assessment changes.
*/
function SumUp({ period, control, waiting }: SumUpProperties): JSX.Element {
  const [isAsked, setAsked] = useState(false);
  return (
    <div className="ask-place">
      <div className="ad-period-lines">
        <Checkpoint period={period} control={control} />
        <SumUpLine
          isBusy={control.busy}
          onPress={() => {
            setAsked(true);
          }}
        />
      </div>
      {isAsked && (
        <ConfirmLine
          {...closingAsk(waiting)}
          confirmLabel={SUM_UP}
          isBusy={control.busy}
          onConfirm={() => {
            void control.didAct((api) => api.closePeriod.mutate({ periodId: period.id }));
          }}
          onCancel={() => {
            setAsked(false);
          }}
        />
      )}
    </div>
  );
}

function SumUpLine({
  isBusy,
  onPress,
}: {
  readonly isBusy: boolean;
  readonly onPress: () => void;
}): JSX.Element {
  return (
    <div className="ad-period-line">
      <span>Когда все оценены, подведите итоги: ответы больше не меняются</span>
      <button type="button" className="btn" disabled={isBusy} onClick={onPress}>
        {SUM_UP}
      </button>
    </div>
  );
}

/**
Starts a new assessment with one press: the server names its month by itself.
*/
function StartNew({ control }: ActProperties): JSX.Element {
  return (
    <button
      type="button"
      className="btn p"
      disabled={control.busy}
      onClick={() => {
        void control.didAct((api) => api.openPeriod.mutate());
      }}
    >
      Начать новую оценку
    </button>
  );
}

/**
Nothing is collected: a new assessment starts here, and the results of the last one stay a press away.
*/
function BetweenAssessments({
  control,
  hasPastResults,
}: ActProperties & { readonly hasPastResults: boolean }): JSX.Element {
  return (
    <div className="ad-period-line">
      <div className="ad-actions">
        <StartNew control={control} />
        {hasPastResults && (
          <Link className="btn" href={analysisHref({})}>
            Итоги прошлой оценки
          </Link>
        )}
      </div>
    </div>
  );
}

export interface PeriodControlProperties {
  /**
  The assessment that runs now; null when its results are summed up and nothing is collected.
  */
  readonly period: Period | null;
  readonly viewerId: string;
  readonly waiting?: readonly string[];
  readonly hasPastResults?: boolean;
}

/**
The administrator's hand on the assessment: sum up the results of the running one, or start a new one.
The block stands on its own and brings its styles along, so any screen can carry it.
*/
export function PeriodControl({
  period,
  viewerId,
  waiting = [],
  hasPastResults = false,
}: PeriodControlProperties): JSX.Element {
  const control = useScreenActions(viewerId);
  return (
    <section className="card ad-period-bar" aria-label="Управление оценкой">
      {period === null ? (
        <BetweenAssessments control={control} hasPastResults={hasPastResults} />
      ) : (
        <SumUp key={period.id} period={period} control={control} waiting={waiting} />
      )}
      <Problem text={control.problem} />
    </section>
  );
}
