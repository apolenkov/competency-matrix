import type { RatingChange } from "../../contract/sheet.ts";

export interface RevisionBatch {
  readonly requestId: string;
  readonly expected: string;
  readonly ratings: readonly RatingChange[];
}

interface Options {
  readonly expected: () => string;
  readonly accept: (id: string) => void;
  readonly write: (batch: RevisionBatch) => Promise<string>;
  readonly isRefused: (error: unknown) => boolean;
}

/**
The server may have written an earlier batch even when its answer was lost. Settle that
exact request before sending newer fields based on its version. A definite refusal
instead leaves the queue free to split a bad batch or discard a refused field.
*/
export function createRevisionSave(
  options: Options,
): (ratings: readonly RatingChange[]) => Promise<void> {
  let pending: RevisionBatch | undefined;
  const send = async (batch: RevisionBatch): Promise<void> => {
    pending = batch;
    try {
      options.accept(await options.write(batch));
      pending = undefined;
    } catch (error) {
      if (options.isRefused(error)) pending = undefined;
      throw error;
    }
  };
  return async (ratings) => {
    if (pending !== undefined) {
      const retry = pending;
      await send(retry);
      if (JSON.stringify(retry.ratings) === JSON.stringify(ratings)) return;
    }
    await send({ expected: options.expected(), requestId: crypto.randomUUID(), ratings });
  };
}
