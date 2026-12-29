import { TRPCClientError } from "@trpc/client";
import { useRouter } from "next/navigation";
import { useState } from "react";

import type { RatingChange, SaveState, SheetActions } from "../../contract/sheet.ts";
import type { RestorePreview } from "../../contract/sheet-history.ts";
import type { AppRouter } from "../../server/api/router.ts";
import { isAnswered } from "../admin/use-screen-actions.ts";
import { SIGNED_OUT_TEXT } from "../sheet/foot.tsx";
import { createRefusals, type Refusals } from "../sheet/use-drafts.ts";
import { createApi } from "./api-client.ts";
import { createRevisionActions } from "./live-actions.ts";
import { createSavingQueue, type Failure, type SavingQueue } from "./saving-queue.ts";
import { useUnsavedWarning } from "./use-unsaved.ts";

const NOT_SIGNED_IN = 401;
const FIRST_SERVER_ERROR = 500;
const NO_CONNECTION = "Нет связи с сервером. Оценки не потеряны, попробуйте ещё раз";

type ApiError = TRPCClientError<AppRouter>;

function answerOf(error: unknown): ApiError["data"] {
  return error instanceof TRPCClientError ? (error as ApiError).data : null;
}

function isRefusal(error: unknown): boolean {
  const status = answerOf(error)?.httpStatus;
  return status !== undefined && status < FIRST_SERVER_ERROR;
}

function failureOf(error: unknown): Failure {
  if (answerOf(error)?.httpStatus === NOT_SIGNED_IN) return "signedOut";
  return isRefusal(error) ? "refused" : "later";
}

function textOf(error: unknown): string {
  if (failureOf(error) === "signedOut") return SIGNED_OUT_TEXT;
  return error instanceof Error && isRefusal(error) ? error.message : NO_CONNECTION;
}

export interface SheetControl {
  readonly actions: SheetActions;
  readonly compare: (revisionId: string) => Promise<RestorePreview | undefined>;
  readonly restore: (preview: RestorePreview) => Promise<readonly string[] | undefined>;
  readonly flush: SavingQueue["flush"];
  /**
  Copies the answers of the last period and names the skills it wrote.
  */
  readonly takePrevious: () => Promise<readonly string[]>;
  /**
  Why the last action did not happen; empty when all is well.
  */
  readonly problem: string;
  /**
  Tells the screen which drafts the server has not accepted.
  */
  readonly subscribeRefusals: Refusals["subscribe"];
}

interface QueueEvents {
  readonly onRefused: (error: unknown, skillId: string) => void;
  /**
  The server has taken all it is going to take.
  */
  readonly onSettled: () => void;
}

function useSavingQueue(
  save: (ratings: readonly RatingChange[]) => Promise<void>,
  { onRefused, onSettled }: QueueEvents,
): { readonly queue: SavingQueue; readonly saveState: SaveState } {
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [queue] = useState(() =>
    createSavingQueue({
      save,
      onState: (state) => {
        setSaveState(state);
        if (state === "saved" || state === "refused") onSettled();
      },
      failureOf,
      onRefused,
    }),
  );
  useUnsavedWarning(queue);
  return { queue, saveState };
}

interface RefusingQueue {
  readonly queue: SavingQueue;
  readonly saveState: SaveState;
  readonly subscribeRefusals: Refusals["subscribe"];
}

/**
The queue of the sheet, and what happens to a change that the server does not accept.
*/
function useRefusingQueue(
  save: (ratings: readonly RatingChange[]) => Promise<void>,
  onProblem: (text: string) => void,
): RefusingQueue {
  const router = useRouter();
  const [refusals] = useState(createRefusals);
  const queued = useSavingQueue(save, {
    onRefused: (error, skillId) => {
      onProblem(textOf(error));
      refusals.report(skillId);
    },
    // Fresh data shows what the server has now, also what another window has changed.
    onSettled: () => {
      router.refresh();
    },
  });
  return { ...queued, subscribeRefusals: refusals.subscribe };
}

/**
Runs an action of the sheet after the queue is empty, gives back what it brought, and shows why it did not happen.
*/
function useAction(
  queue: SavingQueue,
  onProblem: (text: string) => void,
): <T>(work: () => Promise<T>) => Promise<T | undefined> {
  const router = useRouter();
  return async <T>(work: () => Promise<T>): Promise<T | undefined> => {
    onProblem("");
    if (!(await queue.flush())) return undefined;
    try {
      const result = await work();
      router.refresh();
      return result;
    } catch (error) {
      onProblem(textOf(error));
      // Without a sign-in or a connection the fresh page would take away what is written on this one.
      if (isAnswered({ status: answerOf(error)?.httpStatus })) router.refresh();
      return undefined;
    }
  };
}

function useSheetApi(viewerId: string, reviewId: string, initial: string | undefined) {
  const [api] = useState(() => createApi(viewerId));
  const [live] = useState(() =>
    initial === undefined
      ? null
      : createRevisionActions(api, reviewId, {
          initial,
          isRefused: (error) => failureOf(error) === "refused",
        }),
  );
  return { api, live };
}

export function useSheetActions(
  reviewId: string,
  viewerId: string,
  initial?: string,
): SheetControl {
  const [problem, setProblem] = useState("");
  const { api, live } = useSheetApi(viewerId, reviewId, initial);
  const { queue, saveState, subscribeRefusals } = useRefusingQueue(
    live?.save ?? ((ratings) => api.save.mutate({ reviewId, ratings: [...ratings] })),
    setProblem,
  );
  const act = useAction(queue, setProblem);
  return {
    problem,
    subscribeRefusals,
    flush: queue.flush,
    compare: async (id) => (live === null ? undefined : act(() => live.compare(id))),
    restore: async (preview) => (live === null ? undefined : act(() => live.restore(preview))),
    takePrevious: async () => (live ? ((await act(live.takePrevious)) ?? []) : []),
    actions: {
      saveState,
      onChange: queue.add,
      onSend: (skillIds, blanks) =>
        void act(() => api.send.mutate({ reviewId, skillIds: [...skillIds], blanks })),
      onRecall: () => void act(() => api.recall.mutate({ reviewId })),
    },
  };
}
