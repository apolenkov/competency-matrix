// Notes of the web database and the single note column of a workbook row.
// Notes with method prefixes are split by side at any number of blocks and in any order;
// lines without a prefix continue the previous block, so another order or several blocks
// of one side are regrouped.
// A label is recognized in any line after any line break, but an unlabeled start before a
// labeled block is refused; a line merely resembling a label is refused everywhere as unsafe.
// An unlabeled note that starts with the "cannot rate" prefix is refused as well.
// An unlabeled note of a single assessed side belongs to the lead: text whose author the label
// does not name must never become visible to the employee.
import { methodNames } from "./form-snapshot.ts";

const CANNOT_RATE_PREFIX = "Не могу оценить: ";

// Books issued before the role was renamed carry the old lead label with the trailing
// colon and space; the reader takes both labels, so an old book still loads. New books
// only ever write the new one.
const SELF_LABELS = methodNames("self").map((name) => `${name}: `);
const LEAD_LABELS = methodNames("review").map((name) => `${name}: `);
const NEWLINE = "\n";
const LINE_BREAK = /\r\n|[\r\n\u{2028}\u{2029}\u{85}]/u;
const LABEL_LIKE = /^\s*(?:самооценка|оценка\s+(?:техлида|лида))\s*(?::|$)/iu;
export const LABEL_IN_NOTE = "Примечание содержит строку, похожую на метку метода";

export interface BookNote {
  readonly selfNote: string;
  readonly leadNote: string;
  readonly cannotRate: boolean;
}

type NoteSide = "SELF" | "LEAD";

interface LabeledEntry {
  readonly side: NoteSide;
  readonly lines: string[];
}

interface LabelStart {
  readonly side: NoteSide;
  readonly text: string;
}

const EMPTY_NOTE: BookNote = { selfNote: "", leadNote: "", cannotRate: false };

function cannotRateReason(note: string): string {
  return note.slice(CANNOT_RATE_PREFIX.length);
}

function textAfter(line: string, labels: readonly string[]): string | null {
  const label = labels.find((prefix) => line.startsWith(prefix));
  return label === undefined ? null : line.slice(label.length);
}

function labelStart(line: string): LabelStart | null {
  const self = textAfter(line, SELF_LABELS);
  if (self !== null) return { side: "SELF", text: self };
  const lead = textAfter(line, LEAD_LABELS);
  return lead === null ? null : { side: "LEAD", text: lead };
}

function isLabelLike(line: string): boolean {
  return LABEL_LIKE.test(line);
}

export function ensureNoLabelLines(note: string): void {
  if (note.split(LINE_BREAK).some((line) => isLabelLike(line))) throw new Error(LABEL_IN_NOTE);
}

function parseLabeled(lines: readonly string[]): LabeledEntry[] | null {
  const entries: LabeledEntry[] = [];
  for (const line of lines) {
    const start = labelStart(line);
    if (start !== null) {
      entries.push({ side: start.side, lines: [start.text] });
    } else if (entries.length === 0 || isLabelLike(line)) {
      return null;
    } else {
      entries.at(-1)?.lines.push(line);
    }
  }
  return entries;
}

function sideLines(entries: readonly LabeledEntry[], side: NoteSide): string[] {
  return entries.filter((entry) => entry.side === side).flatMap(({ lines }) => lines);
}

function isCannotRateEntry(entry: LabeledEntry): boolean {
  return entry.side === "LEAD" && entry.lines.join(NEWLINE).startsWith(CANNOT_RATE_PREFIX);
}

function stripLeadPrefix(entry: LabeledEntry): LabeledEntry {
  const text = entry.lines.join(NEWLINE);
  return text.startsWith(CANNOT_RATE_PREFIX)
    ? { side: entry.side, lines: [cannotRateReason(text)] }
    : entry;
}

function labeledNote(entries: readonly LabeledEntry[], isLeadFilled: boolean): BookNote {
  const isCannotRate = !isLeadFilled && entries.some((entry) => isCannotRateEntry(entry));
  const normalized = isCannotRate
    ? entries.map((entry) => (entry.side === "LEAD" ? stripLeadPrefix(entry) : entry))
    : entries;
  return {
    selfNote: sideLines(normalized, "SELF").join(NEWLINE),
    leadNote: sideLines(normalized, "LEAD").join(NEWLINE),
    cannotRate: isCannotRate,
  };
}

// An unlabeled note goes to the lead even when only the self-rating is filled: the employee
// must not see a text whose author no label names.
function plainNote(note: string, isSingleSide: boolean): BookNote | null {
  return isSingleSide ? { selfNote: "", leadNote: note, cannotRate: false } : null;
}

const isPlainSelfEntry = (entry: LabeledEntry): boolean =>
  entry.side === "SELF" && entry.lines.length > 1;

// True when the note gives lines without a label to the employee's side: they may be a lead's
// continuation shown to the employee, so the load report counts such notes.
export function hasUnlabeledSelfLines(note: string): boolean {
  const lines = note.split(LINE_BREAK);
  const isLabeled = labelStart(lines[0] ?? "") !== null;
  return isLabeled && parseLabeled(lines)?.some((entry) => isPlainSelfEntry(entry)) === true;
}

// Null means unlabeled text with no single assessed side or unsafe lines; the loader
// refuses such a note with its positions.
export function decodeBookNote(
  note: string,
  isSelfFilled: boolean,
  isLeadFilled: boolean,
): BookNote | null {
  if (note === "") return EMPTY_NOTE;
  const lines = note.split(LINE_BREAK);
  const first = lines[0] ?? "";
  if (labelStart(first) === null) {
    const isRefused =
      note.startsWith(CANNOT_RATE_PREFIX) || lines.some((line) => isLabelLike(line));
    return isRefused ? null : plainNote(note, isSelfFilled !== isLeadFilled);
  }
  const entries = parseLabeled(lines);
  return entries === null ? null : labeledNote(entries, isLeadFilled);
}
