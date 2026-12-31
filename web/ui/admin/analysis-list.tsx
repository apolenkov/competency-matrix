"use client";

import Link from "next/link";
import type { JSX } from "react";

import type { AdminRow, AdminSheet, AnalysisRole, Verdict } from "../../contract/admin.ts";
import { Icon } from "../picker/icon.tsx";
import { TextField } from "../shell/text-field.tsx";
import {
  AGREEMENT_FILTERS,
  analysisHref,
  axisLevels,
  bandOf,
  byAgreement,
  capitalize,
  FIRST_VIEW,
  formatPoints,
  foundPeople,
  gradeWords,
  hrGrade,
  isAlarm,
  isFirstView,
  type LevelZone,
  listHref,
  missingPointsNote,
  nextOrder,
  type PeopleOrder,
  type PeopleSort,
  productLine,
  scalePct,
  sortedPeople,
  VERDICT_MARK,
  VERDICT_SHORT,
  VERDICT_WORDS,
  type ViewState,
} from "./model.ts";
import { levelNote, levelWord, percentText } from "./role-reasons-model.ts";

const WAIT_WORD = "Итога нет";

const ARROWS: Readonly<Record<Verdict, JSX.Element>> = {
  below: <path d="m5 8 5 5 5-5" />,
  above: <path d="M10 16V4M5 9l5-5 5 5" />,
  match: <path d="M4 7.5h12M4 12.5h12" />,
};

/**
The way to a person: the chosen person joins the filters already standing in the address.
*/
function hrefOf(row: AdminRow, view: ViewState): string {
  return analysisHref({ review: row.reviewId, view });
}

function waitWord(row: AdminRow): string {
  return row.isLevelMissing === true ? "Нет уровня в шкале" : capitalize(missingPointsNote(row));
}

function ariaOf(row: AdminRow, isClosed: boolean): string {
  const today = isClosed && row.grade !== null ? hrGrade(row.grade, isClosed) : null;
  const grade = today ?? row.grade ?? "";
  const score =
    row.points === null
      ? `${WAIT_WORD.toLowerCase()}: ${waitWord(row)}`
      : `балл ${formatPoints(row.points)}`;
  const verdict =
    row.verdict === null ? "" : `, грейд против навыков: ${VERDICT_WORDS[row.verdict]}`;
  return `${row.name}, ${row.matches?.map((role) => roleLabel(role)).join(", ") ?? row.roleName}, ${grade}, ${score}${verdict} ${productLine(row)}`;
}

function listed(people: readonly AdminRow[], { filter, query, order }: ViewState) {
  return sortedPeople(byAgreement(foundPeople(people, query), filter), order);
}

function VerdictTag({ verdict }: { readonly verdict: Verdict }): JSX.Element {
  return (
    <span className={`tag ${VERDICT_MARK[verdict]}`.trim()}>
      <svg className="al-i" viewBox="0 0 20 20" aria-hidden="true">
        {ARROWS[verdict]}
      </svg>
      {capitalize(VERDICT_SHORT[verdict])}
    </span>
  );
}

function scaleLabel(row: AdminRow, isClosed: boolean): string {
  const grade = row.grade === null ? "Грейда нет" : gradeWords(row.grade, isClosed);
  const zone = row.gradeLevel === null ? "" : `, для грейда уровень ${row.gradeLevel}`;
  if (row.points === null) return `${grade}${zone}, ${WAIT_WORD.toLowerCase()}`;
  const level = row.level === null ? "" : `, по навыкам ${row.level}`;
  return `${grade}${zone}${level}, ${formatPoints(row.points)} из 1000`;
}

/**
The pair that places one person on the points scale: the row of the list and the scale of the
detail are both built on it.
*/
export interface ScaleProperties {
  readonly row: AdminRow;
  readonly zones: readonly LevelZone[];
  /**
  The results are summed up: the grade beside them is the one of today.
  */
  readonly isClosed: boolean;
}

/**
The color of the point: green where the grade and the skills agree, yellow where they do not.
*/
function markOf({ verdict }: AdminRow): string {
  return verdict === null ? "" : VERDICT_MARK[verdict];
}

export function ScaleCell({ row, zones, isClosed }: ScaleProperties): JSX.Element {
  const band = row.gradeLevel === null ? null : bandOf(zones, row.gradeLevel);
  return (
    <span
      className={`al-scale ${markOf(row)}`.trim()}
      role="img"
      aria-label={scaleLabel(row, isClosed)}
    >
      <i className="al-track" />
      {band !== null && (
        <i
          className="al-band"
          style={{ left: `${scalePct(band.from)}%`, width: `${scalePct(band.to - band.from)}%` }}
        />
      )}
      {zones.slice(1).map((zone) => (
        <i key={zone.level} className="al-tick" style={{ left: `${scalePct(zone.from)}%` }} />
      ))}
      {row.points !== null && (
        <i className="al-point" style={{ left: `${scalePct(row.points)}%` }} />
      )}
    </span>
  );
}

/*
Past this share of the scale a name written to the right would leave the card.
*/
const LATE_PCT = 75;

function axisClass(zone: LevelZone, kept: readonly LevelZone[]): string | undefined {
  if (!kept.includes(zone)) return "al-spare";
  return scalePct(zone.from) > LATE_PCT ? "al-late" : undefined;
}

/**
The names of the levels over the scale. A phone has no room for all of them: with an own level
named it keeps that one and the next, and the next only where the two do not run together.
*/
export function ScaleAxis({
  zones,
  own = null,
}: {
  readonly zones: readonly LevelZone[];
  readonly own?: string | null;
}): JSX.Element {
  const kept = own === null ? zones : axisLevels(zones, own);
  return (
    <span className="al-axis" aria-hidden="true">
      {zones.map((zone) => (
        <span
          key={zone.level}
          className={axisClass(zone, kept)}
          style={{ left: `${scalePct(zone.from)}%` }}
        >
          {zone.level}
        </span>
      ))}
    </span>
  );
}

function roleLabel(role: AnalysisRole): string {
  return [role.roleName, levelWord(role), percentText(role), levelNote(role)]
    .filter(Boolean)
    .join(" · ");
}

export function SeniorLine({ row }: { readonly row: AdminRow }): JSX.Element | null {
  const text = productLine(row);
  return text === "" ? null : <span className="al-senior small">{text}</span>;
}

function NameLine({ row, isClosed }: Omit<ScaleProperties, "zones">): JSX.Element {
  return (
    <span className="al-name">
      <b>{row.name}</b>
      {row.matches?.length ? (
        row.matches.map((role) => (
          <span key={role.roleName} className="al-match small">
            {roleLabel(role)}
            {role.percentage !== null && (
              <span className="al-strip">
                <i style={{ width: `${role.percentage}%` }} />
              </span>
            )}
          </span>
        ))
      ) : (
        <span className="sub small">
          {[row.roleName, row.assignedLevel].filter(Boolean).join(" · ")}
        </span>
      )}
      <SeniorLine row={row} />
      {row.isSelfOnly && row.points !== null && (
        <span className="sub small">Балл по самооценке, без лида</span>
      )}
      {row.grade && <span className="sub small">{hrGrade(row.grade, isClosed)}</span>}
    </span>
  );
}

interface SortProperties {
  readonly order: PeopleOrder;
  readonly by: PeopleSort;
  readonly title: string;
  readonly wide?: boolean;
  readonly onSort: (by: PeopleSort) => void;
}

function sortDirection(isActive: boolean, isAscending: boolean): "asc" | "desc" | undefined {
  if (!isActive) return undefined;
  return isAscending ? "asc" : "desc";
}

function sortLabel(title: string, direction: "asc" | "desc" | undefined): string | undefined {
  if (direction === undefined) return undefined;
  return direction === "asc" ? `${title}, по возрастанию` : `${title}, по убыванию`;
}

function SortButton({ order, by, title, wide = false, onSort }: SortProperties): JSX.Element {
  const isActive = order.by === by;
  const direction = sortDirection(isActive, order.isAscending);
  return (
    <button
      type="button"
      className={wide ? "al-sort wide" : "al-sort"}
      aria-pressed={isActive}
      aria-label={sortLabel(title, direction)}
      data-order={direction}
      onClick={() => {
        onSort(by);
      }}
    >
      {title}
      {direction !== undefined && <Icon shape={direction === "asc" ? "arrowUp" : "arrowDown"} />}
    </button>
  );
}

interface HeadProperties {
  readonly zones: readonly LevelZone[];
  readonly order: PeopleOrder;
  readonly onSort: (by: PeopleSort) => void;
}

function ListHead({ zones, order, onSort }: HeadProperties): JSX.Element {
  return (
    <div className="al-row al-head">
      <span>Человек</span>
      <ScaleAxis zones={zones} />
      <span className="al-sort-lbl" aria-hidden="true">
        Сортировка:
      </span>
      <SortButton order={order} by="points" title="Балл" onSort={onSort} />
      <SortButton order={order} by="differences" title="Расхождений" wide onSort={onSort} />
      <SortButton order={order} by="verdict" title="Итог" onSort={onSort} />
    </div>
  );
}

function RowVerdict({ row }: { readonly row: AdminRow }): JSX.Element {
  return row.verdict === null ? (
    <span className="al-wait">{waitWord(row)}</span>
  ) : (
    <VerdictTag verdict={row.verdict} />
  );
}

function VerdictCell({ row }: { readonly row: AdminRow }): JSX.Element {
  return (
    <span className="al-verdict">
      <RowVerdict row={row} />
      {isAlarm(row) && <span className="al-alarm small">Пересмотреть грейд</span>}
      {row.differences !== null && <span className="al-mob">Расхождений: {row.differences}</span>}
    </span>
  );
}

function RowLine({
  row,
  zones,
  isClosed,
  href,
}: ScaleProperties & { readonly href: string }): JSX.Element {
  return (
    <li>
      <Link className="al-row" prefetch={false} href={href} aria-label={ariaOf(row, isClosed)}>
        <NameLine row={row} isClosed={isClosed} />
        <ScaleCell row={row} zones={zones} isClosed={isClosed} />
        <span className="al-num">{row.points === null ? "" : formatPoints(row.points)}</span>
        <span className="al-diffs">{row.differences ?? ""}</span>
        <VerdictCell row={row} />
      </Link>
    </li>
  );
}

interface PartProperties {
  readonly sheet: AdminSheet;
  readonly view: ViewState;
  readonly onChange: (next: Partial<ViewState>) => void;
}

function Search({
  query,
  onQuery,
}: {
  readonly query: string;
  readonly onQuery: (query: string) => void;
}): JSX.Element {
  return (
    <TextField
      type="search"
      label={<span className="sr">Найти человека</span>}
      labelClassName="al-search"
      inputClassName="ad-input al-find"
      placeholder="Имя или роль…"
      value={query}
      onChange={onQuery}
    />
  );
}

function AgreementChips({
  people,
  view,
  onChange,
}: Omit<PartProperties, "sheet"> & {
  readonly people: readonly AdminRow[];
}): JSX.Element {
  return (
    <div className="al-seg" role="group" aria-label="Кого показать">
      {AGREEMENT_FILTERS.map(([value, title]) => (
        <button
          key={title}
          type="button"
          className={
            value === "gap" && people.some((row) => isAlarm(row)) ? "btn slim al-warn" : "btn slim"
          }
          aria-pressed={view.filter === value}
          onClick={() => {
            onChange({ filter: value });
          }}
        >
          {title} <b>{byAgreement(people, value).length}</b>
        </button>
      ))}
    </div>
  );
}

/**
The one button that puts the list back to its first look; it shows only when something is chosen.
*/
function Reset({ view, onChange }: Omit<PartProperties, "sheet">): JSX.Element | null {
  if (isFirstView(view)) return null;
  return (
    <button
      type="button"
      className="btn slim"
      onClick={() => {
        onChange(FIRST_VIEW);
      }}
    >
      Сбросить
    </button>
  );
}

function Tools({ sheet, view, onChange }: PartProperties): JSX.Element {
  const searched = foundPeople(sheet.people, view.query);
  const count = byAgreement(searched, view.filter).length;
  return (
    <section className="al-tools" aria-label="Фильтры оценок">
      <AgreementChips people={searched} view={view} onChange={onChange} />
      <div className="al-side-tools">
        <span className="sr" role="status">
          Показано {count} из {sheet.people.length}
        </span>
        <Search
          query={view.query}
          onQuery={(query) => {
            onChange({ query });
          }}
        />
        <Reset view={view} onChange={onChange} />
      </div>
    </section>
  );
}

function NotFound({
  onChange,
}: {
  readonly onChange: (next: Partial<ViewState>) => void;
}): JSX.Element {
  return (
    <p className="al-empty">
      Никого не нашли.{" "}
      <button
        type="button"
        className="link"
        onClick={() => {
          onChange({ filter: "all", query: "" });
        }}
      >
        Сбросить поиск и фильтр
      </button>
    </p>
  );
}

function ListBody({
  sheet,
  view,
  zones,
  onChange,
}: PartProperties & { readonly zones: readonly LevelZone[] }): JSX.Element {
  const shown = listed(sheet.people, view);
  if (shown.length > 0) {
    return (
      <ul className="al-rows">
        {shown.map((row) => (
          <RowLine
            key={row.reviewId}
            row={row}
            zones={zones}
            isClosed={sheet.closedOn !== null}
            href={hrefOf(row, view)}
          />
        ))}
      </ul>
    );
  }
  return <NotFound onChange={onChange} />;
}

function Legend(): JSX.Element {
  return (
    <div className="al-key">
      <span>
        <i className="k-band" /> грейд
      </span>
      <span>
        <i className="k-point" /> балл по навыкам
      </span>
      <span>
        <i className="k-point g" /> совпал с грейдом
      </span>
      <span>
        <i className="k-point w" /> разошёлся, нужен пересмотр
      </span>
    </div>
  );
}

export interface AnalysisListProperties extends PartProperties {
  readonly zones: readonly LevelZone[];
}

/**
Everyone in one list: the HR grade and the points on a single scale, filters, search and sorting,
the ones who disagree first. A row opens the person. The chosen view comes from the screen, so it
survives the walk to a person and back; a fresh entry from the menu hands a first one.
*/
export function AnalysisList({
  sheet,
  zones,
  view,
  onChange,
}: AnalysisListProperties): JSX.Element {
  return (
    <>
      <Tools sheet={sheet} view={view} onChange={onChange} />
      <nav className="al-card card" aria-label="Люди">
        <ListHead
          zones={zones}
          order={view.order}
          onSort={(by) => {
            onChange({ order: nextOrder(view.order, by) });
          }}
        />
        <ListBody sheet={sheet} view={view} zones={zones} onChange={onChange} />
      </nav>
      <Legend />
    </>
  );
}

export interface AnalysisSideProperties {
  readonly sheet: AdminSheet;
  readonly selectedId: string;
  readonly view: ViewState;
}

/**
The same found people in a narrow column beside the person: the way to walk the list without
losing the chosen filter.
*/
export function AnalysisSide({ sheet, selectedId, view }: AnalysisSideProperties): JSX.Element {
  return (
    <nav className="al-side card" aria-label="Люди">
      <Link className="btn al-back" href={listHref(view)}>
        ← Все люди
      </Link>
      {listed(sheet.people, view).map((row) => (
        <Link
          key={row.reviewId}
          className="al-siderow"
          prefetch={false}
          href={hrefOf(row, view)}
          aria-current={row.reviewId === selectedId ? "true" : undefined}
        >
          <NameLine row={row} isClosed={sheet.closedOn !== null} />
          {row.points !== null && <b>{formatPoints(row.points)}</b>}
        </Link>
      ))}
    </nav>
  );
}
