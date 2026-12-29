"use client";

import { TRPCClientError } from "@trpc/client";
import { useRouter } from "next/navigation";
import { useState } from "react";

import type { SaveState, SheetActions } from "../../contract/sheet.ts";
import type { AppRouter } from "../../server/api/router.ts";
import { isAnswered } from "../admin/use-screen-actions.ts";
import type { ApiClient } from "../data/api-client.ts";
import { createApi } from "../data/api-client.ts";
import { createSavingQueue, type Failure, type SavingQueue } from "../data/saving-queue.ts";
import { useUnsavedWarning } from "../data/use-unsaved.ts";
import { SIGNED_OUT_TEXT } from "../sheet/model.ts";
import { createRefusals, type Refusals } from "../sheet/use-drafts.ts";

const NOT_SIGNED_IN = 401;
const REFUSAL_CEILING = 500;
const OFFLINE = "Нет связи с сервером. Оценки не потеряны, попробуйте ещё раз";

interface Sink {
  readonly setProblem: (text: string) => void;
  readonly refresh: () => void;
}

function httpStatus(error: unknown): number | undefined {
  type ApiError = TRPCClientError<AppRouter>;
  return error instanceof TRPCClientError ? (error as ApiError).data?.httpStatus : undefined;
}

function howItFailed(error: unknown): Failure {
  const status = httpStatus(error);
  if (status === NOT_SIGNED_IN) return "signedOut";
  return status !== undefined && status < REFUSAL_CEILING ? "refused" : "later";
}

/**
The sentence the browser shows in place of a silent failure.
*/
function wordsOfFailure(error: unknown): string {
  const status = httpStatus(error);
  if (status === NOT_SIGNED_IN) return SIGNED_OUT_TEXT;
  return status !== undefined && status < REFUSAL_CEILING && error instanceof Error
    ? error.message
    : OFFLINE;
}

interface DraftQueue {
  readonly queue: SavingQueue;
  readonly saveState: SaveState;
  readonly subscribeRefusals: Refusals["subscribe"];
}

/**
The queue of drafts that goes to `adminSave`; a refusal marks its skill and says why.
*/
function useDraftQueue(api: ApiClient, reviewId: string, sink: Sink): DraftQueue {
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [refusals] = useState(createRefusals);
  const [queue] = useState(() =>
    createSavingQueue({
      save: (ratings) => api.adminSave.mutate({ reviewId, ratings: [...ratings] }),
      onState: (state) => {
        setSaveState(state);
        if (state === "saved" || state === "refused") sink.refresh();
      },
      failureOf: howItFailed,
      onRefused: (error, skillId) => {
        sink.setProblem(wordsOfFailure(error));
        refusals.report(skillId);
      },
    }),
  );
  useUnsavedWarning(queue);
  return { queue, saveState, subscribeRefusals: refusals.subscribe };
}

/**
Waits for the drafts, then does the action and shows what the server answered.
*/
async function afterDrafts(
  queue: SavingQueue,
  sink: Sink,
  work: () => Promise<unknown>,
): Promise<void> {
  sink.setProblem("");
  if (!(await queue.flush())) return;
  try {
    await work();
  } catch (error) {
    sink.setProblem(wordsOfFailure(error));
    // Without a sign-in or a connection the fresh page would take away what is written on this one.
    if (!isAnswered({ status: httpStatus(error) })) return;
  }
  sink.refresh();
}

function noRecall(): void {
  // An administrator's sent answer stands: it is fixed by fixing the marks, not recalled.
}

export interface AdminSheetControl {
  readonly flush: SavingQueue["flush"];
  readonly actions: SheetActions;
  readonly problem: string;
  readonly subscribeRefusals: Refusals["subscribe"];
}

/**
The same hands as the tech lead's sheet, only on the administrator's side: saving goes to
`adminSave`, sending to `adminSend`, and an administrator's sent answer stands as it is.
*/
export function useAdminSheetActions(reviewId: string, viewerId: string): AdminSheetControl {
  const router = useRouter();
  const [problem, setProblem] = useState("");
  const sink: Sink = {
    setProblem,
    refresh: () => {
      router.refresh();
    },
  };
  const [api] = useState(() => createApi(viewerId));
  const { queue, saveState, subscribeRefusals } = useDraftQueue(api, reviewId, sink);
  return {
    problem,
    flush: queue.flush,
    subscribeRefusals,
    actions: {
      saveState,
      onChange: queue.add,
      onSend: (skillIds: readonly string[]) => {
        void afterDrafts(queue, sink, () =>
          api.adminSend.mutate({ reviewId, skillIds: [...skillIds] }),
        );
      },
      onRecall: noRecall,
    },
  };
}
