/**
The result as it was issued. Live ratings are not read here, so a correction shows only in the next result.
*/
import { canReadGrade, type Viewer } from "../../../src/logic/review/access.ts";
import type { ResultSheet } from "../../contract/result.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { FOREIGN, Refusal, refuseIf } from "../refusal.ts";
import { inTransaction, type Store } from "../store/database.ts";
import { writeView } from "../store/journal.ts";
import { readRequests } from "../store/requests.ts";
import { type IssuedCopy, lastResult } from "../store/results.ts";
import { lockReview } from "../store/reviews.ts";
import { withoutWeight } from "./pairs.ts";
import { NOT_ISSUED } from "./request-actions.ts";
import { requestList } from "./request-list.ts";
import { dayOf } from "./wording.ts";

function copyOf({
  content,
  issuedAt,
  number,
  readAt,
}: IssuedCopy): Omit<ResultSheet, "reviewId" | "requests"> {
  const { personName, roleName, reviewerName, periodTitle, assignedLevel, agreement } = content;
  const { score, thresholds, growth, leadAbove, skills } = content;
  return {
    personName,
    roleName,
    reviewerName,
    periodTitle,
    assignedLevel,
    agreement,
    score,
    thresholds,
    growth,
    leadAbove,
    issuedOn: dayOf(issuedAt),
    number,
    isRead: readAt !== null,
    skills: skills.map((skill) => withoutWeight(skill)),
  };
}

async function sheetOf(store: Store, reviewId: string): Promise<ResultSheet> {
  const last = await lastResult(store, reviewId);
  if (last === null) throw new Refusal(NOT_ISSUED);
  const requests = await readRequests(store, reviewId);
  const own = requests.filter(({ byAdmin }) => !byAdmin);
  return { reviewId, ...copyOf(last), requests: requestList(own, last.content.skills) };
}

/**
Those who may read the grade get the issued copy: it holds the self-rating, so a tech lead who may not read it
does not get the result, and the person the result is about never does. Every look goes into the journal.
*/
export function resultSheet(
  client: PrismaClient,
  viewer: Viewer,
  reviewId: string,
): Promise<ResultSheet> {
  return inTransaction(client, async (store) => {
    const { row, facts } = await lockReview(store, reviewId);
    refuseIf(!canReadGrade(viewer, row, facts), FOREIGN);
    const sheet = await sheetOf(store, reviewId);
    await writeView(store, viewer.personId, row);
    return sheet;
  });
}

/**
The own result of a person: there is none for them to see. The arguments stay so that the callers and the tests
of the rule keep asking the server.
*/
export const ownResultSheet: (client: PrismaClient, viewer: Viewer) => Promise<null> = () =>
  Promise.resolve(null);
