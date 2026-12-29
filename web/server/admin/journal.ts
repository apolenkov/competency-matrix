/**
The journal in words. Decisions come from the journal itself, the rest from the ratings and the results.
The screen of the whole journal adds the two filters the owner asked for: by person and by action.
*/
import type { Viewer } from "../../../src/logic/review/access.ts";
import type { JournalEntry } from "../../contract/admin.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { ABOUT_PERSON, CORRECTED, EVENT_WORDS, ISSUED } from "../review/journal-words.ts";
import { correctionDrafts, sendingDrafts } from "../review/rating-drafts.ts";
import { dayAndTime, type JournalDraft, type Naming, withReviewer } from "../review/wording.ts";
import type { Store } from "../store/database.ts";
import { latestEvents, type StoredEvent } from "../store/journal.ts";
import { namesOf } from "../store/people.ts";
import { latestCorrections } from "../store/ratings.ts";
import { latestIssues } from "../store/results.ts";
import { currentReviewOf, subjectsOf } from "../store/reviews.ts";
import { latestSends } from "../store/sends.ts";
import { heldBackFrom } from "./held-back.ts";
import { choicesOf, type JournalChoices, type JournalLimits } from "./journal-choices.ts";
import {
  chosenCorrections,
  chosenEvents,
  chosenIssues,
  chosenSends,
  isWanted,
  type JournalFilter,
} from "./journal-filter.ts";
import { readAsAdmin } from "./work.ts";

const MOST_ENTRIES = 100;
const NOBODY = "не назначен";

/**
An entry before the people get their names; `done` is the action word that the filter offers.
*/
interface Draft extends JournalDraft {
  /**
  When set, it stands in bold in place of the actor: the phrase below then names the actor itself.
  */
  readonly headline?: Naming;
  readonly done: string;
  /**
  A look at the scores: what the journal of actions only keeps out of sight.
  */
  readonly isView?: boolean;
}

/**
A draft with its words ready.
*/
interface Named extends Draft {
  readonly who: string;
  readonly what: string;
}

/**
One line of the journal screen: the entry and whom its name opens.
*/
export interface JournalScreenRow {
  readonly id: string;
  readonly who: string;
  /**
  The person the name leads to; null for a headline and for somebody already removed.
  */
  readonly whoId: string | null;
  readonly what: string;
  readonly at: string;
  readonly action: string;
  /**
  Whom the entry speaks of, the actor first: what the person filter matches against.
  */
  readonly persons: readonly string[];
  /**
  A look at the scores: the actions-only switch of the screen cuts these lines out.
  */
  readonly isView: boolean;
}

export interface JournalScreen extends JournalChoices {
  readonly rows: readonly JournalScreenRow[];
}

/**
What has happened to a person says nothing without the person; any other subject carries its own name.
*/
function sayChange(event: StoredEvent, name: Naming): string {
  const { action, targetId, subject } = event;
  const whose = targetId !== null && ABOUT_PERSON.has(action) ? `${name(targetId)}, ` : "";
  return withReviewer(`${EVENT_WORDS[action]}: ${whose}${subject ?? ""}`, event, name);
}

function sayTarget(event: StoredEvent, targetId: string, name: Naming): string {
  const { action, fromReviewerId, toReviewerId } = event;
  const text = `${EVENT_WORDS[action]}: ${name(targetId)}`;
  return action === "CHANGE_REVIEWER"
    ? `${text}, ${name(fromReviewerId)} → ${name(toReviewerId)}`
    : text;
}

function sayEvent(event: StoredEvent, name: Naming): string {
  const { action, targetId, subject } = event;
  if (subject !== null) return sayChange(event, name);
  if (targetId !== null) return sayTarget(event, targetId, name);
  return action === "VIEW_RATINGS" ? "просмотр баллов группы" : EVENT_WORDS[action];
}

function fromEvent(event: StoredEvent): Draft {
  const { id, actorId, at, action, targetId, fromReviewerId, toReviewerId } = event;
  const people = [targetId, fromReviewerId, toReviewerId].filter((person) => person !== null);
  return {
    id,
    actorId,
    at,
    people,
    done: EVENT_WORDS[action],
    isView: action === "VIEW_RATINGS",
    say: (name) => sayEvent(event, name),
  };
}

/**
Whose journal it is, and what of it was asked for.
*/
interface Asked extends JournalLimits {
  readonly filter: JournalFilter;
}

async function sends(store: Store, { unseen, filter }: Asked): Promise<Draft[]> {
  const chosen = chosenSends(filter);
  return sendingDrafts(store, await latestSends(store, unseen, { chosen, most: MOST_ENTRIES }));
}

async function corrections(store: Store, { unseen, filter }: Asked): Promise<Draft[]> {
  if (!isWanted(filter, CORRECTED)) return [];
  const asked = { chosen: chosenCorrections(filter), most: MOST_ENTRIES };
  return correctionDrafts(store, await latestCorrections(store, unseen, asked));
}

/**
Nothing of the self-rating of the people this viewer checks and has not finished with goes into the journal, and
nothing of what other administrators have rated about anybody they check.
*/
async function limitsOf(store: Store, viewer: Viewer): Promise<JournalLimits> {
  const { reviewIds: heldBack, personIds, checkedIds: checked } = await heldBackFrom(store, viewer);
  const own = await currentReviewOf(store, viewer.personId);
  // The issue does not end it: the result may be reconsidered while the period is open.
  const isHidesLists = own !== null || heldBack.length > 0;
  const unseen = { viewerId: viewer.personId, heldBack };
  return {
    unseen,
    hidden: { ...unseen, checked, hidesLists: isHidesLists, heldBackPeople: personIds },
  };
}

async function issues(store: Store, { unseen, filter }: Asked): Promise<Draft[]> {
  if (!isWanted(filter, ISSUED)) return [];
  const asked = { chosen: chosenIssues(filter), most: MOST_ENTRIES };
  const rows = await latestIssues(store, unseen, asked);
  const subjects = await subjectsOf(store, rows);
  return rows.map(({ id, reviewId, issuedById, issuedAt }) => {
    const subject = subjects.get(reviewId) ?? "";
    return {
      id,
      actorId: issuedById,
      at: issuedAt,
      people: [subject],
      done: ISSUED,
      say: (name) => `${ISSUED}: ${name(subject)}`,
    };
  });
}

async function draftsOf(store: Store, asked: Asked): Promise<Draft[]> {
  const chosen = chosenEvents(asked.filter);
  const events = await latestEvents(store, asked.hidden, { chosen, most: MOST_ENTRIES });
  return [
    ...events.map((event) => fromEvent(event)),
    ...(await sends(store, asked)),
    ...(await corrections(store, asked)),
    ...(await issues(store, asked)),
  ].toSorted((a, b) => b.at.getTime() - a.at.getTime());
}

async function nameDrafts(store: Store, drafts: readonly Draft[]): Promise<Named[]> {
  const names = await namesOf(
    store,
    drafts.flatMap(({ actorId, people }) => [actorId, ...people]),
  );
  const name: Naming = (personId) => names.get(personId ?? "") ?? NOBODY;
  return drafts.map((draft) => ({
    ...draft,
    who: draft.headline?.(draft.actorId) ?? name(draft.actorId),
    what: draft.say(name),
  }));
}

async function workingActors(store: Store, drafts: readonly Draft[]): Promise<ReadonlySet<string>> {
  const actors = [...new Set(drafts.map(({ actorId }) => actorId))];
  const rows = await store.person.findMany({
    where: { id: { in: actors }, isActive: true, deletedAt: null },
    select: { id: true },
  });
  return new Set(rows.map(({ id }) => id));
}

function screenRow(row: Named, alive: ReadonlySet<string>): JournalScreenRow {
  const isPerson = row.headline === undefined && alive.has(row.actorId);
  return {
    id: row.id,
    who: row.who,
    whoId: isPerson ? row.actorId : null,
    what: row.what,
    at: dayAndTime(row.at),
    action: row.done,
    persons: [row.actorId, ...row.people],
    isView: row.isView === true,
  };
}

async function entriesOf(store: Store, asked: Asked): Promise<Named[]> {
  const found = await draftsOf(store, asked);
  return nameDrafts(store, found.slice(0, MOST_ENTRIES));
}

// Reuse the screen query inside the card snapshot, without loading the filter choices.
export async function filteredEntries(
  store: Store,
  viewer: Viewer,
  filter: JournalFilter,
): Promise<JournalEntry[]> {
  const rows = await entriesOf(store, { ...(await limitsOf(store, viewer)), filter });
  return rows.map(({ id, who, what, at }) => ({ id, who, what, at: dayAndTime(at) }));
}

async function screenOf(
  store: Store,
  viewer: Viewer,
  filter: JournalFilter,
): Promise<JournalScreen> {
  const limits = await limitsOf(store, viewer);
  const chosen = await entriesOf(store, { ...limits, filter });
  const alive = await workingActors(store, chosen);
  return {
    rows: chosen.map((row) => screenRow(row, alive)),
    ...(await choicesOf(store, limits)),
  };
}

/**
The journal screen: the same hiding of looks as everywhere, plus the two filters and the
person each name opens.
*/
export function journalView(
  client: PrismaClient,
  viewer: Viewer,
  filter: JournalFilter,
): Promise<JournalScreen> {
  return readAsAdmin(client, viewer, (store) => screenOf(store, viewer, filter));
}

/**
The same rows in the words of the contract: what a client of the router gets.
*/
export function journalEntries(
  client: PrismaClient,
  viewer: Viewer,
  filter: JournalFilter,
): Promise<JournalEntry[]> {
  return readAsAdmin(client, viewer, (store) => filteredEntries(store, viewer, filter));
}
