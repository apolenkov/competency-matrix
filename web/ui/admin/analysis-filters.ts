import type { AdminRow, Verdict } from "../../contract/admin.ts";

export const VERDICT_WORDS: Readonly<Record<Verdict, string>> = {
  below: "грейд выше навыков",
  above: "навыки выше грейда",
  match: "совпадает",
};

/**
The verdict of the list row in short words: the column has no room for the full phrase.
*/
export const VERDICT_SHORT: Readonly<Record<Verdict, string>> = {
  below: "грейд выше",
  above: "навыки выше",
  match: "совпало",
};

/**
The color of the verdict mark: a grade and skills that disagree either way call for a look,
a match is green.
*/
export const VERDICT_MARK: Readonly<Record<Verdict, string>> = {
  below: "w",
  above: "w",
  match: "g",
};

/**
Which people the list shows by the grade against the skills; "none" holds those without a verdict.
*/
export type VerdictFilter = Verdict | "none" | null;

/**
Whom the analysis list shows: those whose grade and skills disagree stand together in "gap",
those without a score stand in "none". A score without a comparable grade stays in "all".
*/
export type AgreementFilter = "all" | "gap" | "match" | "none";

export const AGREEMENT_FILTERS: readonly (readonly [AgreementFilter, string])[] = [
  ["all", "Все"],
  ["gap", "Разошлись"],
  ["match", "Совпало"],
  ["none", "Не готовы"],
];

/**
The grade and the skills disagree, whichever is higher: the administrator should look at the person.
*/
function hasGap({ verdict }: Pick<AdminRow, "verdict">): boolean {
  return verdict !== null && verdict !== "match";
}

export function isAlarm(row: AdminRow): boolean {
  return row.hasMainMarks && hasGap(row);
}

function isAgreement(row: AdminRow, filter: AgreementFilter): boolean {
  if (filter === "all") return true;
  if (filter === "gap") return hasGap(row);
  return filter === "match" ? row.verdict === "match" : row.points === null;
}

export function byAgreement(
  people: readonly AdminRow[],
  filter: AgreementFilter,
): readonly AdminRow[] {
  return people.filter((row) => isAgreement(row, filter));
}

export function byVerdict(people: readonly AdminRow[], filter: VerdictFilter): readonly AdminRow[] {
  return filter === null ? people : people.filter((row) => (row.verdict ?? "none") === filter);
}

export type PeopleSort = "points" | "differences" | "verdict";

export interface PeopleOrder {
  readonly by: PeopleSort;
  readonly isAscending: boolean;
}

export const FIRST_ORDER: PeopleOrder = { by: "verdict", isAscending: false };

/**
The order of the verdict column: those who disagree stand first, the grade behind the skills
before the skills behind the grade, then the matches, and those without an outcome last.
*/
const VERDICT_RANK: Readonly<Record<Verdict | "none", number>> = {
  below: 0,
  above: 1,
  match: 2,
  none: 3,
};

function rankOf({ verdict }: AdminRow): number {
  return VERDICT_RANK[verdict ?? "none"];
}

/**
A press on the order in use turns it round; another one starts from the largest.
*/
export function nextOrder(order: PeopleOrder, by: PeopleSort): PeopleOrder {
  return { by, isAscending: order.by === by && !order.isAscending };
}

function byNumber(a: number | null, b: number | null, way: number): number {
  return a === null || b === null ? Number(a === null) - Number(b === null) : way * (a - b);
}

/**
Those without the number stand last whichever way the list turns; equals go by name.
By the verdict the list first splits into the ranks above: the plain way (the first press, the
arrow down) stands the most striking disagreement on top and those without an outcome last.
Inside a rank it falls back on the points, so the largest of each group stands on top.
*/
export function sortedPeople(
  people: readonly AdminRow[],
  { by, isAscending }: PeopleOrder,
): readonly AdminRow[] {
  const way = isAscending ? 1 : -1;
  return people.toSorted((left, right) => {
    const names = left.name.localeCompare(right.name, "ru");
    const byNumber_ = (a: number | null, b: number | null): number => {
      const numbers = byNumber(a, b, way);
      return numbers === 0 ? names : numbers;
    };
    if (by === "verdict") {
      // The rank counts from the loudest disagreement to the silence, so the ways turn opposite.
      const rank = way * (rankOf(right) - rankOf(left));
      return rank === 0 ? byNumber_(left.points, right.points) : rank;
    }
    return byNumber_(left[by], right[by]);
  });
}

export function foundPeople(people: readonly AdminRow[], query: string): readonly AdminRow[] {
  const wanted = query.trim().toLowerCase();
  return people.filter((row) => {
    const roles = row.matches?.map((role) => role.roleName) ?? [];
    return [row.name, row.roleName, ...roles].join(" ").toLowerCase().includes(wanted);
  });
}

export function resolveSelected(
  people: readonly AdminRow[],
  wanted: string | undefined,
): AdminRow | undefined {
  return wanted === undefined || wanted === ""
    ? undefined
    : people.find((row) => row.reviewId === wanted);
}

/**
Which skills of the comparison show; "all" also holds the matches and the refusals of the lead, so
a question can be asked about any of them.
*/
export type DiffFilter = "diff" | "self" | "lead" | "all";

export const DIFF_FILTERS: readonly (readonly [DiffFilter, string])[] = [
  ["diff", "Расхождения"],
  ["self", "Себе выше"],
  ["lead", "Лид выше"],
  ["all", "Все"],
];
