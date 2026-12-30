"use client";

import "./journal.css";
import "../../../ui/admin/period.css";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type JSX, useMemo } from "react";

import type { JournalScreen, JournalScreenRow } from "../../../server/admin/journal.ts";
import { JournalList } from "../../../ui/admin/journal-list.tsx";
import {
  filterJournalRows,
  isFirstView,
  JOURNAL_PAGE_SIZE,
  journalQueryOf,
  type JournalView,
  pageOfRows,
  parseJournalQuery,
  type RowWindow,
} from "../../../ui/admin/journal-query.ts";
import { PageLinks } from "../../../ui/admin/page-links.tsx";
import { Band, type Nav } from "../../../ui/band.tsx";
import { PersonChoice } from "../../../ui/person/person-choice.tsx";

const ALL = "Все";

export interface JournalScreenProperties {
  readonly screen: JournalScreen;
  readonly nav: Nav;
}

function PersonPick({
  people,
  person,
  onPick,
}: {
  readonly people: JournalScreen["people"];
  readonly person: string;
  readonly onPick: (value: string) => void;
}): JSX.Element {
  return (
    <PersonChoice
      title="Человек"
      hint="Человек"
      empty={ALL}
      items={people}
      value={person}
      isBusy={false}
      onChange={onPick}
    />
  );
}

function ActionPick({
  actions,
  action,
  onPick,
}: {
  readonly actions: readonly string[];
  readonly action: string;
  readonly onPick: (value: string) => void;
}): JSX.Element {
  return (
    <PersonChoice
      title="Действие"
      hint="Действие"
      empty={ALL}
      items={actions.map((name) => ({ id: name, name }))}
      value={action}
      isBusy={false}
      onChange={onPick}
    />
  );
}

/**
The switch that keeps the looks out of sight, and the reset beside it: the reset stands
in the line only while the address holds a choice.
*/
function ViewSwitch({
  view,
  onPick,
  onReset,
}: {
  readonly view: JournalView;
  readonly onPick: (part: Partial<JournalView>) => void;
  readonly onReset: () => void;
}): JSX.Element {
  return (
    <>
      <button
        type="button"
        className="btn"
        aria-pressed={view.onlyActions}
        onClick={() => {
          onPick({ onlyActions: !view.onlyActions });
        }}
      >
        Только действия
      </button>
      {isFirstView(view) ? null : (
        <button type="button" className="btn" onClick={onReset}>
          Сбросить
        </button>
      )}
    </>
  );
}

interface FilterRowProperties {
  readonly view: JournalView;
  readonly people: JournalScreen["people"];
  readonly actions: readonly string[];
  readonly onPick: (part: Partial<JournalView>) => void;
  readonly onReset: () => void;
}

/**
The line of choices above the records: whom and what the address filters by.
*/
function FilterRow({ view, people, actions, onPick, onReset }: FilterRowProperties): JSX.Element {
  return (
    <div className="jn-filters">
      <PersonPick
        people={people}
        person={view.person}
        onPick={(value) => {
          onPick({ person: value });
        }}
      />
      <ActionPick
        actions={actions}
        action={view.action}
        onPick={(value) => {
          onPick({ action: value });
        }}
      />
      <ViewSwitch view={view} onPick={onPick} onReset={onReset} />
    </div>
  );
}

interface JournalCardProperties {
  readonly screen: JournalScreen;
  readonly view: JournalView;
  readonly page: RowWindow<JournalScreenRow>;
  readonly href: (view: JournalView) => string;
  readonly onPick: (part: Partial<JournalView>) => void;
  readonly onReset: () => void;
}

function JournalCard({
  screen,
  view,
  page,
  href,
  onPick,
  onReset,
}: JournalCardProperties): JSX.Element {
  return (
    <section className="card pad">
      <FilterRow
        view={view}
        people={screen.people}
        actions={screen.actions}
        onPick={onPick}
        onReset={onReset}
      />
      <JournalList entries={page.rows} limit={page.rows.length} />
      <PageLinks
        page={page.page}
        pages={page.pages}
        hrefOf={(target) => href({ ...view, page: target })}
      />
    </section>
  );
}

function counterOf(rows: readonly unknown[], total: number): string {
  return rows.length === total ? String(total) : `${String(rows.length)} из ${String(total)}`;
}

function JournalBand({ nav, count }: { readonly nav: Nav; readonly count: string }): JSX.Element {
  return <Band nav={nav} crumbs={[]} title="Журнал" sub={`Записей: ${count}.`} />;
}

/**
The whole journal: the newest first, the names open the person, and the filters with the page
live in the address, so back and reload come back to the same journal. No ratings in the
lines, as everywhere in the journal.
*/
export function JournalScreenView({ screen, nav }: JournalScreenProperties): JSX.Element {
  const parameters = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const view = useMemo(() => parseJournalQuery(parameters), [parameters]);
  const rows = useMemo(() => filterJournalRows(screen.rows, view), [screen.rows, view]);
  const page = pageOfRows(rows, JOURNAL_PAGE_SIZE, view.page);
  const href = (next: JournalView): string => `${pathname}${journalQueryOf(next)}`;
  return (
    <>
      <JournalBand nav={nav} count={counterOf(rows, screen.rows.length)} />
      <main id="main-content" className="wrap ad-page">
        <JournalCard
          screen={screen}
          view={view}
          page={page}
          href={href}
          onPick={(part) => {
            router.push(href({ ...view, ...part, page: 1 }));
          }}
          onReset={() => {
            router.push(pathname);
          }}
        />
      </main>
    </>
  );
}
