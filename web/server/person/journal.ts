/**
The journal of one person: their own steps and the steps taken about them. The words match the
common journal, but the answer is asked by who looks: a tech lead gets no word of the
self-rating, of the looks at ratings, of the administrator's rating or of the result, and the
person themselves gets only their own steps, the sign-ins and the drafts among them — neither the
tech lead's work about themselves nor the admin's, while their own work as a reviewer over
others stands in their journal in full.
*/
import type { JournalEntry } from "../../contract/admin.ts";
import type { AuditAction, AuditEvent, Prisma } from "../../generated/client.ts";
import { ABOUT_PERSON, EVENT_WORDS } from "../review/journal-words.ts";
import { correctionDrafts, sendingDrafts, workDrafts } from "../review/rating-drafts.ts";
import { dayAndTime, type JournalDraft, type Naming, withReviewer } from "../review/wording.ts";
import type { Selection, Store } from "../store/database.ts";
import { draftRunsBy } from "../store/draft-runs.ts";
import { namesOf } from "../store/people.ts";
import { readCorrections, type Side } from "../store/ratings.ts";
import { readSends } from "../store/sends.ts";

const MOST_ENTRIES = 100;
/**
The sign-ins and the drafts have a limit of their own, so that daily work pushes no sending out of the journal.
*/
const MOST_WORK = 50;
const NOBODY = "не назначен";
/**
The administrator's rating is in no list below: only its line in the events tells of it.
*/
const SIDES: Side[] = ["SELF", "LEAD"];

interface JournalSource {
  readonly scope: "lead" | "own";
  readonly personId: string;
  readonly reviewId: string | null;
}

interface Draft extends JournalDraft {
  /**
  When set, it stands in place of the actor, as the self-rating sent leads its own line.
  */
  readonly headline?: () => string;
}

/**
The journal stands on the card of the person, so the change of their data needs no "person" in it.
*/
const WORDS = { ...EVENT_WORDS, CHANGE_PERSON: "изменены данные" };

/**
All that a tech lead learns of the decisions about their person. What the person did about others is not here.
*/
const LEAD_ACTIONS: AuditAction[] = [
  "CHANGE_REVIEWER",
  "CHANGE_ROLE",
  "CHANGE_TEAM",
  "CHANGE_PERSON",
];

/**
The hidden part never leaves the database, so it does not take the place of what may be shown.
*/
function eventsFor(source: JournalSource): Prisma.AuditEventWhereInput {
  const { personId } = source;
  return source.scope === "lead"
    ? { targetId: personId, action: { in: LEAD_ACTIONS } }
    : // One's own steps and nothing done about oneself: neither a look, nor a rating, nor a change of the data.
      { actorId: personId, action: { not: "SIGN_IN" } };
}

// Changes to a person may contain an HR grade and a role. Only the admin journal may show them.
function publicSubject(event: AuditEvent): string | null {
  return event.action === "CHANGE_PERSON" ? null : event.subject;
}

/**
A change of a person whose journal it is not says whose it was.
*/
function sayEvent(source: JournalSource, event: AuditEvent, name: Naming): string {
  const { action, targetId } = event;
  const words = WORDS[action];
  const subject = publicSubject(event);
  if (subject === null) return targetId === null ? words : `${words}: ${name(targetId)}`;
  const isOther = targetId !== null && targetId !== source.personId && ABOUT_PERSON.has(action);
  return withReviewer(`${words}: ${isOther ? `${name(targetId)}, ` : ""}${subject}`, event, name);
}

async function eventDrafts(
  store: Store,
  source: JournalSource,
  { chosen, most }: Selection<Prisma.AuditEventWhereInput>,
): Promise<Draft[]> {
  const rows = await store.auditEvent.findMany({
    where: chosen,
    orderBy: { at: "desc" },
    take: most,
  });
  return rows.map((event) => ({
    id: event.id,
    actorId: event.actorId,
    at: event.at,
    people: [event.targetId, event.fromReviewerId, event.toReviewerId].filter(
      (person): person is string => person !== null,
    ),
    say: (name) => sayEvent(source, event, name),
  }));
}

/**
What the scope may hear of one review: the tech lead nothing of the self-rating. The person gets their own work
only, over themselves and over the others they check, and nothing that others have sent or corrected.
*/
function ratingsFor({ scope, personId, reviewId }: JournalSource) {
  return scope === "own"
    ? { by: personId, where: { side: { in: SIDES } } }
    : { by: undefined, where: { reviewId: reviewId ?? "", side: "LEAD" as const } };
}

async function sentDrafts(store: Store, source: JournalSource): Promise<Draft[]> {
  const { by, where } = ratingsFor(source);
  const author = by === undefined ? {} : { authorId: by };
  const rows = await readSends(store, { ...where, ...author }, MOST_ENTRIES);
  return sendingDrafts(store, rows);
}

async function changeDrafts(store: Store, source: JournalSource): Promise<Draft[]> {
  const { by, where } = ratingsFor(source);
  const author = by === undefined ? {} : { actorId: by };
  return correctionDrafts(
    store,
    await readCorrections(store, { ...where, ...author }, MOST_ENTRIES),
  );
}

/**
The sign-ins and the drafts. Both are told to the person alone: for anybody else a draft would be a trace of an
unsent rating.
*/
async function ownWork(store: Store, source: JournalSource): Promise<Draft[]> {
  const { scope, personId } = source;
  if (scope !== "own") return [];
  const chosen = { actorId: personId, action: "SIGN_IN" } as const;
  return [
    ...(await eventDrafts(store, source, { chosen, most: MOST_WORK })),
    ...(await workDrafts(store, await draftRunsBy(store, personId, MOST_WORK))),
  ];
}

const byTime = (a: Draft, b: Draft): number => b.at.getTime() - a.at.getTime();

/**
The latest entries about the person, newest first.
*/
export async function personJournal(store: Store, source: JournalSource): Promise<JournalEntry[]> {
  const asked = { chosen: eventsFor(source), most: MOST_ENTRIES };
  const steps = [
    ...(await eventDrafts(store, source, asked)),
    ...(await sentDrafts(store, source)),
    ...(await changeDrafts(store, source)),
  ]
    .toSorted(byTime)
    .slice(0, MOST_ENTRIES);
  const drafts = [...steps, ...(await ownWork(store, source))].toSorted(byTime);
  const names = await namesOf(
    store,
    drafts.flatMap(({ actorId, people }) => [actorId, ...people]),
  );
  const name: Naming = (personId) => names.get(personId ?? "") ?? NOBODY;
  return drafts.map(({ id, actorId, at, say, headline }) => ({
    id,
    // The sent self-rating leads its own line and needs no actor's name.
    who: headline === undefined ? name(actorId) : headline(),
    what: say(name),
    at: dayAndTime(at),
  }));
}
