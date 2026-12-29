import type { PeopleListRow as Row } from "../../contract/people.ts";
import type { Query } from "../admin/view-address.ts";

export const GROUPS = [
  ["people", "по людям"],
  ["roles", "по ролям"],
  ["leads", "по лидам"],
] as const;

export interface Selection {
  readonly group: (typeof GROUPS)[number][0];
  readonly lead: string;
  readonly product: string;
  readonly person: string;
  /**
  A part of the name, typed on a phone.
  */
  readonly find: string;
}

export function selectionOf(query: Query): Selection {
  return {
    group: GROUPS.find(([value]) => value === query.group)?.[0] ?? "people",
    lead: typeof query.lead === "string" ? query.lead : "",
    product: typeof query.product === "string" ? query.product : "",
    person: typeof query.person === "string" ? query.person : "",
    find: typeof query.find === "string" ? query.find : "",
  };
}

export function peopleHref({ group, ...words }: Selection): string {
  const shown = { group: group === "people" ? "" : group, ...words };
  const parameters = new URLSearchParams();
  for (const key of ["group", "lead", "product", "person", "find"] as const)
    if (shown[key] !== "") parameters.set(key, shown[key]);
  return parameters.size === 0 ? "/admin/people" : `/admin/people?${parameters.toString()}`;
}

function plain(words: string): string {
  return words.trim().toLowerCase().replaceAll("ё", "е");
}

export function filtered(rows: readonly Row[], { lead, product, find }: Selection): Row[] {
  return rows.filter(
    (row) =>
      plain(row.name).includes(plain(find)) &&
      (!lead || row.lead?.id === lead) &&
      (!product || row.products.some((item) => item.id === product)),
  );
}

type Names = ReadonlyMap<string, string>;

export const UNKNOWN_CHOICE = "нет в списке";

// The filters of a narrow screen stand in a window, so the screen itself says what narrows the list.
export function chosenNames(
  { lead, product }: Selection,
  { leads, products }: { readonly leads: Names; readonly products: Names },
): string[] {
  return [
    lead && (leads.get(lead) ?? UNKNOWN_CHOICE),
    product && (products.get(product) ?? UNKNOWN_CHOICE),
  ].filter(Boolean);
}

const OUTSIDE = "вне оценки";
const PLURAL = new Intl.PluralRules("ru");

export function moreRoles(count: number): string {
  const rule = PLURAL.select(count);
  if (rule === "one") return `ещё ${String(count)} роль`;
  const word = rule === "few" ? "роли" : "ролей";
  return `ещё ${String(count)} ${word}`;
}

export function countText(rows: readonly Row[]): string {
  const rated = rows.filter((row) => row.assessed === true).length;
  const waiting = rows.filter((row) => row.assessed === false).length;
  const word = PLURAL.select(rated) === "one" ? "Оценён" : "Оценены";
  return `${word} ${String(rated)} из ${String(rated + waiting)}`;
}

/**
Whether a side has rated, in one word; a closed assessment awaits nobody.
*/
export function sideWord(isThere: boolean, { isClosed }: Pick<Row, "isClosed">): string {
  if (isThere) return "есть";
  return isClosed ? "нет" : "ждём";
}

export function notRated({ isClosed }: Pick<Row, "isClosed">): string {
  return isClosed ? "нет оценки" : "ждёт оценки";
}

/**
The words in place of the points of a side: they say "yet" only while the points may still come.
*/
export function notYet(words: string, { isClosed }: Pick<Row, "isClosed">): string {
  return isClosed ? words : `ещё ${words}`;
}

export function emptyRole(row: Row): string {
  if (row.state === "hidden") return "оценка скрыта";
  if (row.assessed === null) return OUTSIDE;
  return row.assessed ? "подходящей роли нет" : notRated(row);
}

/**
What the rating waits for, in the words of the server that a wide row shows beside the role.
*/
function waitingLine(row: Row): string {
  return reasonNote(row.roles[0]?.reason ?? row.pendingReason ?? notRated(row));
}

const NOT_ALL_RATED = "Не все навыки оценены";

/**
Why the level is not final or not there at all, in the short words of a row.
*/
export function reasonNote(reason: string): string {
  return reason === NOT_ALL_RATED ? "не всё оценено" : reason;
}

function ratedLine(row: Row, isUnderRole: boolean): string {
  const [role] = row.roles;
  if (role === undefined) return emptyRole(row);
  const note = role.reason === null ? "" : reasonNote(role.reason);
  const level = role.level ?? (note === "" ? "без уровня" : "");
  return [level, isUnderRole ? "" : role.name, note].filter(Boolean).join(" · ");
}

const ADMIN = "администратор";

/**
The one line under the name on a phone: the level with the role, or what the rating waits for. Under the heading of
a role its name is not repeated.
*/
export function phoneLine(
  row: Row,
  isUnderRole = false,
): { readonly text: string; readonly isWaiting: boolean } {
  const isWaiting = row.assessed === false && row.state !== "hidden";
  const words = isWaiting ? waitingLine(row) : ratedLine(row, isUnderRole);
  if (!row.isAdmin) return { text: words, isWaiting };
  // The heading of the group has said it already.
  const isSaid = isUnderRole && words === OUTSIDE;
  return { text: isSaid ? ADMIN : `${ADMIN} · ${words}`, isWaiting };
}

interface Group {
  readonly id: string;
  readonly title: string;
  readonly rows: readonly Row[];
}

export function byLead(rows: readonly Row[]): Group[] {
  return [...Map.groupBy(rows, (row) => row.lead?.id ?? "")].map(([id, members]) => ({
    id,
    title: members[0]?.lead?.name ?? "Без лида",
    rows: members,
  }));
}

function groupLabel(row: Row): string {
  if (row.state === "hidden") return "Оценка скрыта";
  return row.assessed === null ? "Вне оценки" : emptyRole(row);
}

function rolePosition(group: Group): number {
  const role = group.rows[0]?.roles[0];
  // Manual roles outside the period come after its catalogue, before rows without a role.
  return role === undefined
    ? Number.MAX_SAFE_INTEGER
    : (role.catalogIndex ?? Number.MAX_SAFE_INTEGER - 1);
}

function roleGroups(rows: readonly Row[]): Group[] {
  const entries = rows.flatMap((row) =>
    row.roles.length === 0
      ? { id: "", title: groupLabel(row), row }
      : row.roles.map((role) => ({
          id: role.name,
          title: role.name,
          row: { ...row, roles: [role] },
        })),
  );
  const groups = [...Map.groupBy(entries, (entry) => entry.id || ":" + entry.title)].map(
    ([id, items]) => ({
      id,
      title: items[0]?.title ?? "",
      rows: items.map((item) => item.row),
    }),
  );
  return groups.toSorted((a, b) => rolePosition(a) - rolePosition(b));
}

export function groupsOf(rows: readonly Row[], group: Selection["group"]): Group[] {
  if (group === "roles") return roleGroups(rows);
  return group === "leads" ? byLead(rows) : [{ id: "", title: "", rows }];
}
