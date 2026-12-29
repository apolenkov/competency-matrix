/**
The lines both journals make of the work on ratings: sent, taken back, corrected and still a draft. Whose rows a
reader may hear of is decided by the query, before they come here.
*/
import type { DraftRun, Sending } from "../../generated/client.ts";
import type { Store } from "../store/database.ts";
import type { StoredCorrection } from "../store/ratings.ts";
import { skillNamesOf, subjectsOf } from "../store/reviews.ts";
import { CORRECTED, SENDING_WORDS, skillCount } from "./journal-words.ts";
import type { JournalDraft, Naming } from "./wording.ts";

const DRAFT = "черновик";

/**
A line about ratings; `done` is the action word that the filter of the common journal offers.
*/
interface RatingDraft extends JournalDraft {
  /**
  When set, it stands in place of the actor: employees send their own self-rating, so the act leads the line.
  */
  readonly headline?: () => string;
  readonly done: string;
}

function sendingDraft(row: Sending, subject: string): RatingDraft {
  const { id, authorId, at, kind, side, skills } = row;
  const isSelf = side === "SELF";
  const done = SENDING_WORDS[isSelf ? "SELF" : "LEAD"][kind];
  const whose = (name: Naming): string => `${name(subject)}, ${skillCount(skills)}`;
  return {
    id,
    actorId: authorId,
    at,
    people: [subject],
    done,
    say: isSelf ? whose : (name) => `${done}: ${whose(name)}`,
    ...(isSelf && { headline: () => done }),
  };
}

function correctionDraft(
  { id, actorId, at }: StoredCorrection,
  subject: string,
  skillName: string,
): RatingDraft {
  const skill = skillName === "" ? "" : `, навык «${skillName}»`;
  return {
    id,
    actorId,
    at,
    people: [subject],
    done: CORRECTED,
    say: (name) => `${CORRECTED}: ${name(subject)}${skill}`,
  };
}

/**
Only for the journal of the author. One's own sheet needs no name, the one of another person does.
*/
function workDraft(run: DraftRun, subject: string): RatingDraft {
  const { id, authorId, changedAt, skillIds } = run;
  const words = `${DRAFT}: изменено ${skillCount(skillIds.length)}`;
  return {
    id,
    actorId: authorId,
    at: changedAt,
    people: [subject],
    done: DRAFT,
    say: (name) => (subject === authorId ? words : `${words}, ${name(subject)}`),
  };
}

/**
Whose review each row is about.
*/
async function subjectIn(
  store: Store,
  rows: readonly { readonly reviewId: string }[],
): Promise<(row: { readonly reviewId: string }) => string> {
  const subjects = await subjectsOf(store, rows);
  return ({ reviewId }) => subjects.get(reviewId) ?? "";
}

export async function sendingDrafts(
  store: Store,
  rows: readonly Sending[],
): Promise<RatingDraft[]> {
  const subjectOf = await subjectIn(store, rows);
  return rows.map((row) => sendingDraft(row, subjectOf(row)));
}

export async function correctionDrafts(
  store: Store,
  rows: readonly StoredCorrection[],
): Promise<RatingDraft[]> {
  const subjectOf = await subjectIn(store, rows);
  const skillOf = await skillNamesOf(store, rows);
  return rows.map((row) => correctionDraft(row, subjectOf(row), skillOf(row)));
}

export async function workDrafts(store: Store, rows: readonly DraftRun[]): Promise<RatingDraft[]> {
  const subjectOf = await subjectIn(store, rows);
  return rows.map((row) => workDraft(row, subjectOf(row)));
}
