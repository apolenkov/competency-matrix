/**
A person's own card and their own journal: only facts about themselves, never a level,
a role or a rating, and nothing about anybody else.
*/
import type { JournalEntry } from "../../contract/admin.ts";
import type { MyCard } from "../../contract/person.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { Refusal } from "../refusal.ts";
import { inSnapshot, inTransaction, type Store } from "../store/database.ts";
import { currentReviewOf } from "../store/reviews.ts";
import { personJournal } from "./journal.ts";

const GONE = "Сессия закончилась. Войдите снова";

const OWN_CARD = {
  name: true,
  email: true,
  jobTitle: { select: { name: true } },
  grade: { select: { name: true } },
  team: { select: { name: true, lead: { select: { id: true, name: true } } } },
} as const;

/**
The one who checks in the open period leads the card; without an open check the tech lead of
the team. A person who leads their own team has no word of themselves in the lead's place.
*/
async function cardOf(store: Store, personId: string): Promise<MyCard> {
  const person = await store.person.findFirst({
    where: { id: personId, deletedAt: null },
    select: OWN_CARD,
  });
  if (person === null) throw new Refusal(GONE);
  const check = await currentReviewOf(store, personId);
  const assigned = check?.row.reviewerId === personId ? null : (check?.row.reviewer?.name ?? null);
  const teamLead = person.team?.lead ?? null;
  const lead = assigned ?? (teamLead === null || teamLead.id === personId ? null : teamLead.name);
  return {
    name: person.name,
    email: person.email,
    team: person.team?.name ?? null,
    lead,
    jobTitle: person.jobTitle?.name ?? null,
    grade: person.grade?.name ?? null,
  };
}

export function myCard(client: PrismaClient, viewer: { personId: string }): Promise<MyCard> {
  return inTransaction(client, (store) => cardOf(store, viewer.personId));
}

/**
The person's own steps; what the tech lead and the administrator do about them stays out of
this answer.
*/
export function personalJournalScreen(
  client: PrismaClient,
  viewer: { personId: string },
): Promise<{ entries: JournalEntry[]; hasSheet: boolean }> {
  const personId = viewer.personId;
  return inSnapshot(client, async (store) => {
    const review = await currentReviewOf(store, personId);
    const entries = await personJournal(store, {
      personId,
      reviewId: review?.row.id ?? null,
      scope: "own",
    });
    return { entries, hasSheet: review !== null };
  });
}

export async function myJournal(
  client: PrismaClient,
  viewer: { personId: string },
): Promise<JournalEntry[]> {
  const result = await personalJournalScreen(client, viewer);
  return result.entries;
}
