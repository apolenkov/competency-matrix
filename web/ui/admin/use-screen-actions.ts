"use client";

import { TRPCClientError } from "@trpc/client";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import type { AppRouter } from "../../server/api/router.ts";
import { type ApiClient, createApi } from "../data/api-client.ts";
import { SIGNED_OUT_TEXT } from "../sheet/model.ts";
import { canBeginAction, isActionBusy } from "./model.ts";

const NOT_SIGNED_IN = 401;
const FIRST_SERVER_ERROR = 500;
const NO_CONNECTION = "Нет связи с сервером. Попробуйте ещё раз";
const NOT_YET = "Прошлое действие ещё идёт. Попробуйте ещё раз";

function statusOf(error: unknown): number | undefined {
  type ApiError = TRPCClientError<AppRouter>;
  return error instanceof TRPCClientError ? (error as ApiError).data?.httpStatus : undefined;
}

function textOf(error: unknown): string {
  const status = statusOf(error);
  if (status === NOT_SIGNED_IN) return SIGNED_OUT_TEXT;
  return status !== undefined && status < FIRST_SERVER_ERROR && error instanceof Error
    ? error.message
    : NO_CONNECTION;
}

/**
Why an action did not happen: the words for the screen and the status of the answer, when there was one.
*/
export interface ActionRefusal {
  readonly words: string;
  readonly status?: number | undefined;
}

/**
Whether the server has refused the action itself. A lost sign-in, connection or server says nothing about it.
*/
export function isAnswered({ status }: Pick<ActionRefusal, "status">): boolean {
  return status !== undefined && status < FIRST_SERVER_ERROR && status !== NOT_SIGNED_IN;
}

export interface ScreenActions {
  /**
  Why the last action did not happen; empty when all is well.
  */
  readonly problem: string;
  /**
  An action runs or fresh data has not arrived yet: the screen waits and takes no new actions.
  */
  readonly busy: boolean;
  /**
  Runs an action of the screen and shows fresh data when the server accepts it.
  */
  readonly didAct: (work: (api: ApiClient) => Promise<unknown>) => Promise<boolean>;
}

export interface AnsweredActions extends ScreenActions {
  /**
  The same action for a form that shows the refusal itself; null when accepted.
  */
  readonly refusalOf: (work: (api: ApiClient) => Promise<unknown>) => Promise<ActionRefusal | null>;
}

/**
The browser asks the server and shows the refusal in its own words.
A synchronous ref flag backs the busy state: two presses in one tick send one mutation,
even before React has redrawn the screen.
*/
export function useScreenActions(viewerId: string): AnsweredActions {
  const [problem, setProblem] = useState("");
  const { busy, refusalOf } = useRequests(viewerId, setProblem);
  return {
    problem,
    busy,
    refusalOf,
    didAct: async (work) => (await refusalOf(work)) === null,
  };
}

type Requests = Pick<AnsweredActions, "busy" | "refusalOf">;

function useRequests(viewerId: string, setProblem: (words: string) => void): Requests {
  const router = useRouter();
  const [api] = useState(() => createApi(viewerId));
  const [isRunning, setRunning] = useState(false);
  const runningNow = useRef(false);
  const [isRefreshing, startRefresh] = useTransition();
  const isBusy = isActionBusy(isRunning, isRefreshing);
  const refusalOf: AnsweredActions["refusalOf"] = async (work) => {
    if (runningNow.current || !canBeginAction(isBusy)) return { words: NOT_YET };
    runningNow.current = true;
    setRunning(true);
    setProblem("");
    try {
      await work(api);
      startRefresh(() => {
        router.refresh();
        runningNow.current = false;
        setRunning(false);
      });
      return null;
    } catch (error) {
      const words = textOf(error);
      setProblem(words);
      runningNow.current = false;
      setRunning(false);
      return { words, status: statusOf(error) };
    }
  };
  return { busy: isBusy, refusalOf };
}
