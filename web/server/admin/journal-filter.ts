/**
The choices of the journal screen as conditions of the queries: a filter that works on the latest rows alone would
never find an old sending.
*/
import { AuditAction, type Prisma, SendingKind } from "../../generated/client.ts";
import { EVENT_WORDS, SENDING_WORDS } from "../review/journal-words.ts";

export interface JournalFilter {
  readonly personId?: string | undefined;
  /**
  The words of the action as the journal says them.
  */
  readonly action?: string | undefined;
  /**
  Without the looks at the ratings.
  */
  readonly onlyActions?: boolean | undefined;
}

type Query = Readonly<Record<string, string | string[] | undefined>>;

function chosenOf(value: Query[string]): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

/**
The choices as the address of the screen names them.
*/
export function filterOf(query: Query): JournalFilter {
  return {
    personId: chosenOf(query.person),
    action: chosenOf(query.action),
    onlyActions: query.actions === "1",
  };
}

export const isWanted = ({ action }: JournalFilter, words: string): boolean =>
  action === undefined || action === words;

function eventsOf(personId: string | undefined): Prisma.AuditEventWhereInput {
  if (personId === undefined) return {};
  const parts = ["actorId", "targetId", "fromReviewerId", "toReviewerId"] as const;
  return { OR: parts.map((part) => ({ [part]: personId })) };
}

export function chosenEvents(filter: JournalFilter): Prisma.AuditEventWhereInput {
  const actions = Object.values(AuditAction)
    .filter((one) => isWanted(filter, EVENT_WORDS[one]))
    .filter((one) => filter.onlyActions !== true || one !== "VIEW_RATINGS");
  return { action: { in: actions }, ...eventsOf(filter.personId) };
}

function sendsOf(personId: string | undefined): Prisma.SendingWhereInput {
  return personId === undefined ? {} : { OR: [{ authorId: personId }, { review: { personId } }] };
}

export function chosenSends(filter: JournalFilter): Prisma.SendingWhereInput {
  // Named by what to leave out: an empty OR beside other conditions would let every sending through.
  const others = (["SELF", "LEAD"] as const).flatMap((side) =>
    Object.values(SendingKind)
      .filter((kind) => !isWanted(filter, SENDING_WORDS[side][kind]))
      .map((kind) => ({ side, kind })),
  );
  return { NOT: others, ...sendsOf(filter.personId) };
}

export function chosenCorrections({ personId }: JournalFilter): Prisma.RatingChangeWhereInput {
  return personId === undefined ? {} : { OR: [{ actorId: personId }, { review: { personId } }] };
}

export function chosenIssues({ personId }: JournalFilter): Prisma.IssuedResultWhereInput {
  return personId === undefined ? {} : { OR: [{ issuedById: personId }, { review: { personId } }] };
}
