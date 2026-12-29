import type { RatingChange } from "../../contract/sheet.ts";
import type { RestorePreview } from "../../contract/sheet-history.ts";
import type { ApiClient } from "./api-client.ts";
import { createRevisionSave } from "./revision-save.ts";

export interface RevisionActions {
  readonly save: (ratings: readonly RatingChange[]) => Promise<void>;
  readonly takePrevious: () => Promise<readonly string[]>;
  readonly compare: (revisionId: string) => Promise<RestorePreview>;
  readonly restore: (preview: RestorePreview) => Promise<readonly string[]>;
}

/**
State shared by all actions of one tab: the last revision this tab wrote.
Keep the version of this tab. A refresh by another tab is not an acknowledgement of our change.
*/
interface RevisionContext {
  readonly api: ApiClient;
  readonly reviewId: string;
  readonly expected: () => string;
  readonly accept: (revisionId: string) => void;
}

/**
Fill the previous review's answers into this tab as a new revision.
*/
function createTakePreviousHandler(context: RevisionContext): () => Promise<readonly string[]> {
  return async () => {
    const result = await context.api.fillPrevious.mutate({
      reviewId: context.reviewId,
      expected: context.expected(),
      requestId: crypto.randomUUID(),
    });
    context.accept(result.revisionId);
    return result.ids;
  };
}

/**
Restore an older revision from its checked preview.
*/
function createRestoreHandler(
  context: RevisionContext,
): (preview: RestorePreview) => Promise<readonly string[]> {
  return async (preview) => {
    const result = await context.api.restoreOwn.mutate({
      reviewId: context.reviewId,
      expected: preview.expected,
      revisionId: preview.revisionId,
      requestId: crypto.randomUUID(),
      confirmed: true,
    });
    context.accept(result.revisionId);
    return result.ids;
  };
}

function createSaveHandler(
  context: RevisionContext,
  isRefused: (error: unknown) => boolean,
): RevisionActions["save"] {
  return createRevisionSave({
    expected: context.expected,
    accept: context.accept,
    isRefused,
    write: async ({ requestId, expected, ratings }) => {
      const result = await context.api.saveOwn.mutate({
        reviewId: context.reviewId,
        requestId,
        expected,
        ratings: [...ratings],
      });
      return result.revisionId;
    },
  });
}

/**
Keep the version of this tab. A refresh by another tab is not an acknowledgement of our change.
*/
export function createRevisionActions(
  api: ApiClient,
  reviewId: string,
  options: { readonly initial: string; readonly isRefused: (error: unknown) => boolean },
): RevisionActions {
  let expected = options.initial;
  const context: RevisionContext = {
    api,
    reviewId,
    expected: () => expected,
    accept: (revisionId) => {
      expected = revisionId;
    },
  };
  return {
    save: createSaveHandler(context, options.isRefused),
    takePrevious: createTakePreviousHandler(context),
    compare: (revisionId) =>
      api.compareOwn.mutate({ reviewId, expected: context.expected(), revisionId }),
    restore: createRestoreHandler(context),
  };
}
