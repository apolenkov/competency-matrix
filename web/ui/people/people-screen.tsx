"use client";

import "./people.css";
import "./people-phone.css";

import { useRouter, useSearchParams } from "next/navigation";
import { type JSX, useState } from "react";

import type { PeopleList } from "../../contract/people.ts";
import { countedRows } from "../admin/dashboard-model.ts";
import { Problem } from "../admin/problem.tsx";
import { type ScreenActions, useScreenActions } from "../admin/use-screen-actions.ts";
import { Band, type Nav } from "../band.tsx";
import { useOutsideAddress } from "../data/use-outside-address.ts";
import { Filters } from "./filters.tsx";
import { countText, filtered, peopleHref, type Selection, selectionOf } from "./grouping.ts";
import { NewPersonForm } from "./new-person.tsx";
import { PeopleRows } from "./people-rows.tsx";

interface OpenerProperties {
  readonly isBusy: boolean;
  readonly onOpen: () => void;
}

function Opener({ isBusy, onOpen }: OpenerProperties): JSX.Element {
  return (
    <div className="pl-tools">
      <button type="button" className="btn p" disabled={isBusy} onClick={onOpen}>
        +<span className="pl-word"> Новый человек</span>
      </button>
    </div>
  );
}

function AddPersonSection({ control }: { readonly control: ScreenActions }): JSX.Element {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  if (!isOpen) {
    return (
      <Opener
        isBusy={control.busy}
        onOpen={() => {
          setIsOpen(true);
        }}
      />
    );
  }
  return (
    <NewPersonForm
      control={control}
      onCreated={(personId) => {
        router.push(`/admin/person/${personId}`);
      }}
      onCancel={() => {
        setIsOpen(false);
      }}
    />
  );
}

export interface PeopleScreenProperties {
  readonly list: PeopleList;
  readonly nav: Nav;
  readonly viewerId: string;
}

/**
The group, the filters and the opened person live in the address, so «back» returns to them and
the menu, which leads to a clean address, shows the whole list again.
*/
function useSelection() {
  const query = Object.fromEntries(useSearchParams());
  const [view, setView] = useState(() => selectionOf(query));
  const noteOwn = useOutsideAddress((words) => {
    setView(selectionOf(Object.fromEntries(words)));
  });

  const change = (update: Partial<Selection>): void => {
    const next = { ...view, person: "", ...update };
    const href = peopleHref(next);
    noteOwn(href);
    globalThis.history.replaceState(null, "", href);
    setView(next);
  };
  return { view, change };
}
export function PeopleScreen({ list, nav, viewerId }: PeopleScreenProperties): JSX.Element {
  const control = useScreenActions(viewerId);
  const { view, change } = useSelection();
  const rows = countedRows(filtered(list.rows, view), viewerId);
  return (
    <>
      <Band nav={nav} crumbs={[]} title="Люди" sub={countText(rows)} />
      <main id="main-content" className="wrap ad-page pl-page pl-people">
        <Problem text={control.problem} />
        <div className="card pad pl-bar">
          <Filters rows={list.rows} view={view} onChange={change} />
          <AddPersonSection control={control} />
        </div>
        {list.rows.length === 0 ? (
          <p className="card pl-empty">Людей пока нет. Создайте первого.</p>
        ) : (
          <PeopleRows control={control} rows={rows} view={view} onChange={change} />
        )}
      </main>
    </>
  );
}
