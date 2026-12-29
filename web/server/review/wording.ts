import { MOMENT_ZONE } from "../../contract/moment.ts";

const MONTHS_IN_YEAR = 100;
const DAY = { day: "numeric", month: "long" } as const;

// A calendar date has no time zone.
function format(options: Intl.DateTimeFormatOptions, date: Date): string {
  return new Intl.DateTimeFormat("ru-RU", { timeZone: "UTC", ...options }).format(date);
}

/**
The code 202612 becomes the month in words and the year, as the screen shows them.
*/
export function periodTitle(code: number): string {
  const year = Math.floor(code / MONTHS_IN_YEAR);
  const month = format({ month: "long" }, new Date(Date.UTC(year, (code % MONTHS_IN_YEAR) - 1)));
  return `${month.charAt(0).toUpperCase()}${month.slice(1)} ${year}`;
}

export function dayAndMonth(date: Date): string {
  return format(DAY, date);
}

export function dayOf(moment: Date): string {
  return format({ ...DAY, timeZone: MOMENT_ZONE }, moment);
}

export function dayAndTime(moment: Date): string {
  const time = { hour: "2-digit", minute: "2-digit", timeZone: MOMENT_ZONE } as const;
  return `${dayOf(moment)}, ${format(time, moment)}`;
}

/**
The changed fields in one line of the journal; empty when nothing has changed.
*/
export function changeLine(parts: readonly (string | null)[]): string {
  return parts.filter((piece) => piece !== null).join("; ");
}

/**
The way to name a person by id; the journal words for an unassigned person stand beside it.
*/
export type Naming = (personId: string | null) => string;

/**
A journal entry before the people get their names: the parties of the act and its words.
*/
export interface JournalDraft {
  readonly id: string;
  readonly actorId: string;
  readonly at: Date;
  readonly people: readonly string[];
  readonly say: (name: Naming) => string;
}

export function withReviewer(
  line: string,
  {
    fromReviewerId,
    toReviewerId,
  }: { readonly fromReviewerId: string | null; readonly toReviewerId: string | null },
  name: Naming,
): string {
  return fromReviewerId === toReviewerId
    ? line
    : `${line}, проверяющий ${name(fromReviewerId)} → ${name(toReviewerId)}`;
}
