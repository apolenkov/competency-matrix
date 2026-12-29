/**
The address of the journal screen: whom and what was filtered out of the records,
and which fifty of them the page shows. Pure: the same helpers read the address and
build the href of the next press.
*/
import { readPageParameter } from "./model.ts";

/**
Records of one page of the journal.
*/
export const JOURNAL_PAGE_SIZE = 50;

export interface JournalView {
  readonly person: string;
  readonly action: string;
  readonly onlyActions: boolean;
  readonly page: number;
}

/**
A reader of the address: URLSearchParams answers it as is.
*/
export interface ParameterReader {
  get(name: string): string | null;
}

/**
The journal as the address names it: absent words and page one are the whole journal.
*/
export function parseJournalQuery(query: ParameterReader): JournalView {
  return {
    person: query.get("person") ?? "",
    action: query.get("action") ?? "",
    onlyActions: query.get("actions") === "1",
    page: readPageParameter(query.get("page") ?? undefined),
  };
}

/**
The query of the address: only what the viewer chose stands there, so the plain
journal keeps the plain address and the browser back has something to return from.
*/
export function journalQueryOf(view: JournalView): string {
  const parameters = new URLSearchParams();
  if (view.person !== "") parameters.set("person", view.person);
  if (view.action !== "") parameters.set("action", view.action);
  if (view.onlyActions) parameters.set("actions", "1");
  if (view.page > 1) parameters.set("page", String(view.page));
  const query = parameters.toString();
  return query === "" ? "" : `?${query}`;
}

/**
Whether the address asks for the whole journal: without a choice there is nothing to reset.
*/
export function isFirstView(view: JournalView): boolean {
  return journalQueryOf(view) === "";
}

/**
The journal line as far as the filters know it: the shape of JournalScreenRow of the server.
*/
export interface JournalLikeRow {
  readonly whoId: string | null;
  readonly persons: readonly string[];
  readonly action: string;
  readonly isView: boolean;
}

function hasPerson(row: JournalLikeRow, person: string): boolean {
  return person === "" || row.whoId === person || row.persons.includes(person);
}

/**
The records the address asks for: the person named by the line, the action chosen,
and the looks kept out of sight while the screen asks for the actions only.
*/
export function filterJournalRows<T extends JournalLikeRow>(
  rows: readonly T[],
  view: JournalView,
): readonly T[] {
  return rows.filter(
    (row) =>
      hasPerson(row, view.person) &&
      (view.action === "" || row.action === view.action) &&
      (!view.onlyActions || !row.isView),
  );
}

export interface RowWindow<T> {
  readonly rows: readonly T[];
  readonly page: number;
  readonly pages: number;
}

/**
This page of the records; a page past the last one falls back to the last, as on the period screen.
*/
export function pageOfRows<T>(rows: readonly T[], pageSize: number, page: number): RowWindow<T> {
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages);
  const from = (current - 1) * pageSize;
  return { rows: rows.slice(from, from + pageSize), page: current, pages };
}
