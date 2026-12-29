import {
  AGREEMENT_FILTERS,
  type AgreementFilter,
  DIFF_FILTERS,
  type DiffFilter,
  FIRST_ORDER,
  type PeopleOrder,
  type PeopleSort,
} from "./analysis-filters.ts";

/*
The screen's address: the chosen person and the chosen filters live in the address, so the
crumb, the "back" and a refresh all return to the same place. What the address does not
know, the screen decides on its own, from the first view.
*/

/**
Words of the query as the page got them: a key may repeat, then its value is a list.
*/
export type Query = Readonly<Record<string, string | string[] | undefined>>;

const ANALYSIS_PAGE = "/admin/analysis";

/**
Whom the analysis list shows, in whose search and order; the screen keeps it, the address carries it.
*/
export interface ViewState {
  readonly filter: AgreementFilter;
  readonly query: string;
  readonly order: PeopleOrder;
}

export const FIRST_VIEW: ViewState = { filter: "all", query: "", order: FIRST_ORDER };

const SORT_WORDS: readonly PeopleSort[] = ["points", "differences", "verdict"];

function orderWord({ by, isAscending }: PeopleOrder): string {
  return `${by}:${isAscending ? "asc" : "desc"}`;
}

function parseOrder(word: string): PeopleOrder {
  const [name = "", way = ""] = word.split(":", 2);
  const by = SORT_WORDS.find((value) => value === name);
  return by === undefined ? FIRST_ORDER : { by, isAscending: way === "asc" };
}

function isFirstOrder(order: PeopleOrder): boolean {
  return orderWord(order) === orderWord(FIRST_ORDER);
}

export function isFirstView(view: ViewState): boolean {
  return view.filter === "all" && view.query === "" && isFirstOrder(view.order);
}

export function parseView(query: Query): ViewState {
  return {
    filter: AGREEMENT_FILTERS.find(([value]) => value === query.filter)?.[0] ?? "all",
    query: typeof query.q === "string" ? query.q : "",
    order: parseOrder(typeof query.sort === "string" ? query.sort : ""),
  };
}

export function parseDiff(word: string | string[] | null | undefined): DiffFilter {
  return DIFF_FILTERS.find(([value]) => value === word)?.[0] ?? "diff";
}

function putView(pairs: URLSearchParams, view: ViewState): void {
  if (view.filter !== "all") pairs.set("filter", view.filter);
  if (view.query !== "") pairs.set("q", view.query);
  if (!isFirstOrder(view.order)) pairs.set("sort", orderWord(view.order));
}

export interface AnalysisAddress {
  /**
  The chosen person; empty on the list.
  */
  readonly review?: string | null;
  readonly view?: ViewState;
  readonly diff?: DiffFilter;
}

/**
The address of the analysis screen: the person first, then every chosen filter that is not a first one.
*/
export function analysisHref(where: AnalysisAddress): string {
  const pairs = new URLSearchParams();
  if (where.review) pairs.set("review", where.review);
  putView(pairs, where.view ?? FIRST_VIEW);
  if (where.diff !== undefined && where.diff !== "diff") pairs.set("diff", where.diff);
  const query = pairs.toString();
  return query === "" ? ANALYSIS_PAGE : `${ANALYSIS_PAGE}?${query}`;
}

/**
The way back to the list: the chosen filters stay, the person leaves.
*/
export function listHref(view: ViewState): string {
  return analysisHref({ view });
}
