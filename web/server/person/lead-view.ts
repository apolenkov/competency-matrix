/**
The tech lead's view: the list of the people they check and one person of it. The lead reads
neither the self-rating, nor the role, nor the HR grade of a person.
*/
import { relationTo, type Viewer } from "../../../src/logic/review/access.ts";
import type { LeadPersonView, LeadTeamRow } from "../../contract/person.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { FOREIGN, Refusal, refuseIf } from "../refusal.ts";
import { otherLeadOf } from "../review/other-lead.ts";
import { dayAndTime } from "../review/wording.ts";
import { inSnapshot, inTransaction, type Store } from "../store/database.ts";
import { lastLeadSent } from "../store/ratings.ts";
import { currentReviewOf, currentReviews, type OpenedReview } from "../store/reviews.ts";
import { personJournal } from "./journal.ts";

interface Titles {
  readonly id: string;
  readonly jobTitle: { readonly name: string } | null;
}

async function titlesOf(
  store: Store,
  reviews: readonly OpenedReview[],
): Promise<Map<string, string>> {
  const rows: Titles[] = await store.person.findMany({
    where: { id: { in: reviews.map(({ row }) => row.personId) } },
    select: { id: true, jobTitle: { select: { name: true } } },
  });
  return new Map(
    rows.flatMap(({ id, jobTitle }) => (jobTitle === null ? [] : [[id, jobTitle.name]])),
  );
}

async function rowsOf(store: Store, reviews: readonly OpenedReview[]): Promise<LeadTeamRow[]> {
  const titles = await titlesOf(store, reviews);
  const rows: LeadTeamRow[] = [];
  for (const review of reviews) {
    const { row } = review;
    const sent = await lastLeadSent(store, row.id);
    rows.push({
      personId: row.personId,
      reviewId: row.id,
      name: row.person.name,
      jobTitle: titles.get(row.personId) ?? null,
      ratedAt: sent === null ? null : dayAndTime(sent),
      otherLead: otherLeadOf(review),
    });
  }
  return rows;
}

/**
The people the lead checks in the open period; those the lead has not rated stand first.
*/
export function leadTeam(client: PrismaClient, viewer: Viewer): Promise<LeadTeamRow[]> {
  return inTransaction(client, async (store) => {
    const reviews = await currentReviews(store, { reviewerId: viewer.personId });
    const mine = reviews.filter(({ row }) => row.personId !== viewer.personId);
    const rows = await rowsOf(store, mine);
    return rows.toSorted(
      (a, b) =>
        Number(a.ratedAt !== null) - Number(b.ratedAt !== null) ||
        a.name.localeCompare(b.name, "ru"),
    );
  });
}

/**
One person the lead checks: the job, the state of the lead's own mark and the journal with
no word of the self-rating.
*/
export function leadPerson(
  client: PrismaClient,
  viewer: Viewer,
  personId: string,
): Promise<LeadPersonView> {
  return inSnapshot(client, async (store) => {
    const review = await currentReviewOf(store, personId);
    if (review === null) throw new Refusal(FOREIGN);
    refuseIf(relationTo(viewer, review.row) !== "reviewer", FOREIGN);
    const sent = await lastLeadSent(store, review.row.id);
    return {
      personId,
      reviewId: review.row.id,
      name: review.row.person.name,
      jobTitle: await titleOf(store, personId),
      ratedAt: sent === null ? null : dayAndTime(sent),
      otherLead: otherLeadOf(review),
      journal: await personJournal(store, { personId, reviewId: review.row.id, scope: "lead" }),
    };
  });
}

async function titleOf(store: Store, personId: string): Promise<string | null> {
  const person = await store.person.findUnique({
    where: { id: personId },
    select: { jobTitle: { select: { name: true } } },
  });
  return person?.jobTitle?.name ?? null;
}
