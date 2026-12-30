import type { JSX, ReactNode } from "react";

import type { PeopleList } from "../../contract/people.ts";
import { Icon } from "../picker/icon.tsx";
import { SheetButton } from "../shell/bottom-sheet.tsx";
import { chosenNames, GROUPS, type Selection, UNKNOWN_CHOICE } from "./grouping.ts";
import { Select } from "./select.tsx";

interface ChoiceProperties {
  readonly title: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly children: ReactNode;
}

function Choice({ title, value, onChange, children }: ChoiceProperties): JSX.Element {
  return (
    <label>
      {title}
      <Select value={value} onChange={onChange}>
        {children}
      </Select>
    </label>
  );
}

interface FilterProperties {
  readonly title: string;
  readonly items: ReadonlyMap<string, string>;
  readonly value: string;
  readonly onChange: (value: string) => void;
}

function Filter({ title, items, value, onChange }: FilterProperties): JSX.Element {
  return (
    <Choice title={title} value={value} onChange={onChange}>
      <option value="">все</option>
      {value && !items.has(value) && <option value={value}>{UNKNOWN_CHOICE}</option>}
      {[...items]
        .toSorted((a, b) => a[1].localeCompare(b[1], "ru"))
        .map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
    </Choice>
  );
}

interface Properties extends Pick<PeopleList, "rows"> {
  readonly view: Selection;
  readonly onChange: (update: Partial<Selection>) => void;
}
function Switch({ view, onChange }: Omit<Properties, "rows">): JSX.Element {
  return (
    <div className="pl-switch" role="group" aria-label="Группировка">
      {GROUPS.map(([key, title]) => (
        <button
          key={key}
          className="btn"
          type="button"
          aria-pressed={view.group === key}
          onClick={() => {
            onChange({ group: key });
          }}
        >
          {title}
        </button>
      ))}
    </div>
  );
}
function options(rows: PeopleList["rows"]) {
  const leads = new Map(
    rows.flatMap((row) => (row.lead === null ? [] : [[row.lead.id, row.lead.name] as const])),
  );
  const products = new Map(
    rows.flatMap((row) => row.products.map((item) => [item.id, item.name] as const)),
  );
  return { leads, products };
}
// The narrow form of Switch: the same grouping as one list.
function GroupList({ view, onChange }: Omit<Properties, "rows">): JSX.Element {
  return (
    <Choice
      title="Показать"
      value={view.group}
      onChange={(value) => {
        const group = GROUPS.find(([key]) => key === value)?.[0];
        if (group !== undefined) onChange({ group });
      }}
    >
      {GROUPS.map(([key, title]) => (
        <option key={key} value={key}>
          {title}
        </option>
      ))}
    </Choice>
  );
}
interface PanelProperties extends Omit<Properties, "rows"> {
  readonly names: ReturnType<typeof options>;
}

function FilterLists({ names, view, onChange }: PanelProperties): JSX.Element {
  return (
    <>
      <Filter
        title="Лид"
        value={view.lead}
        items={names.leads}
        onChange={(lead) => {
          onChange({ lead });
        }}
      />
      <Filter
        title="Продукт"
        value={view.product}
        items={names.products}
        onChange={(product) => {
          onChange({ product });
        }}
      />
    </>
  );
}

/**
A narrow screen keeps the choices in a window: its button says aloud what narrows the list, and the line under the
search shows it.
*/
function FilterWindow({ names, view, onChange }: PanelProperties): JSX.Element {
  const chosen = chosenNames(view, names).join(", ");
  const label = chosen === "" ? "Фильтры" : `Фильтры: ${chosen}`;
  return (
    <>
      <SheetButton className="btn pl-more" label={label} shape="tune" title="Фильтры">
        {() => (
          <div className="pl-choices">
            <GroupList view={view} onChange={onChange} />
            <FilterLists names={names} view={view} onChange={onChange} />
          </div>
        )}
      </SheetButton>
      {chosen !== "" && <span className="pl-why">{chosen}</span>}
    </>
  );
}

/**
The search of a phone. A wide screen shows it only when the address already holds the words.
*/
function Find({ view, onChange }: Omit<Properties, "rows">): JSX.Element {
  return (
    <label className={view.find === "" ? "pl-find" : "pl-find on"}>
      <Icon shape="find" />
      <input
        type="search"
        name="find"
        aria-label="Найти человека"
        placeholder="Поиск…"
        value={view.find}
        onChange={(event) => {
          onChange({ find: event.target.value });
        }}
      />
    </label>
  );
}

export function Filters({ rows, view, onChange }: Properties): JSX.Element {
  const names = options(rows);
  return (
    <>
      <Find view={view} onChange={onChange} />
      <Switch view={view} onChange={onChange} />
      <FilterWindow names={names} view={view} onChange={onChange} />
      <div className="pl-filters">
        <FilterLists names={names} view={view} onChange={onChange} />
      </div>
    </>
  );
}
