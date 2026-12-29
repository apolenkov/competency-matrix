"use client";

import { type CSSProperties, type JSX, useState } from "react";

import {
  allTopics,
  type Cell,
  CELL_H,
  CELL_W,
  cellsOf,
  GROUP_GAP,
  GROUPS,
  grownVariant,
  MARKS,
  type SkylineTopic,
} from "./skyline-data.ts";

type Month = "june" | "december";

const MONTHS: readonly { readonly id: Month; readonly caption: string }[] = [
  { id: "june", caption: "Июнь" },
  { id: "december", caption: "Декабрь" },
];

const DEFAULT_HOVER = "Пример: как навыки выросли за полгода";

// The cell of the mockup: its ink stands inset in the column, one step above the previous.
const CELL_INSET = 2.5;
const CELL_INK_W = 19;
const CELL_INK_H = 8;
const CELL_LIFT = 1.5;
const COLUMN_DELAY = 28;

const CENTURY = 100;
const DECADE = 10;
const TEEN_END = 20;

const WORD_ONE = "навык";
const WORD_FEW = "навыка";
const WORD_MANY = "навыков";
// The word by the last digit of the number; zero and five to nine take the third form.
const WORD_BY_LAST: readonly string[] = [
  WORD_MANY,
  WORD_ONE,
  WORD_FEW,
  WORD_FEW,
  WORD_FEW,
  WORD_MANY,
  WORD_MANY,
  WORD_MANY,
  WORD_MANY,
  WORD_MANY,
];

/**
How many of something in Russian words: the mockup picked one of three plural forms by the
last digit of the number, exactly as its app.js did.
*/
function skills(count: number): string {
  const teens = count % CENTURY;
  const word = teens > DECADE && teens < TEEN_END ? WORD_MANY : WORD_BY_LAST[count % DECADE];
  return `${count} ${word ?? WORD_MANY}`;
}

// The legend swatches repeat the fills of the cells, word for word.
const SWATCH_NONE = "#2a3f50";
const SWATCH_HELP = "#5f7488";
const SWATCH_ALONE = "#a9b8c5";
const SWATCH_HARD = "#fff";
const SWATCH_GROWN = "#ff5a6e";

function cellClass(cell: Cell, variant: number): string {
  return cell === "g" ? `lc-c lc-cg lc-g${variant}` : `lc-c lc-c${cell}`;
}

interface ColumnPlace {
  readonly topic: SkylineTopic;
  readonly index: number;
  readonly x: number;
}

interface Picture {
  readonly columns: readonly ColumnPlace[];
  readonly width: number;
  readonly height: number;
}

/**
Geometry of the whole picture: one column per topic, each group after the first pushes its
columns right by one gap, as the mockup draws them.
*/
function picture(): Picture {
  const topics = allTopics();
  const height = Math.max(...topics.map((topic) => cellsOf(topic).length)) * CELL_H;
  const columns: ColumnPlace[] = [];
  for (const [groupIndex, group] of GROUPS.entries()) {
    for (const topic of group.topics) {
      columns.push({
        topic,
        index: columns.length,
        x: columns.length * CELL_W + groupIndex * GROUP_GAP,
      });
    }
  }
  return { columns, width: topics.length * CELL_W + (GROUPS.length - 1) * GROUP_GAP, height };
}

interface ColumnProperties {
  readonly topic: SkylineTopic;
  readonly index: number;
  readonly x: number;
  readonly height: number;
  readonly onHover: (topic: SkylineTopic) => void;
}

/**
One topic: a column of cells with a transparent field the whole height, so the hover answers
on the empty top of the column too, as in the mockup.
*/
function Column({ topic, index, x, height, onHover }: ColumnProperties): JSX.Element {
  const variant = grownVariant(index);
  const delay: CSSProperties = { transitionDelay: `${index * COLUMN_DELAY}ms` };
  const show = (): void => {
    onHover(topic);
  };
  return (
    <g onPointerOver={show} onPointerDown={show}>
      <rect x={x} y={0} width={CELL_W} height={height} fill="transparent" />
      {cellsOf(topic).map((cell, place) => (
        <rect
          key={place}
          className={cellClass(cell, variant)}
          style={delay}
          x={x + CELL_INSET}
          y={height - (place + 1) * CELL_H + CELL_LIFT}
          width={CELL_INK_W}
          height={CELL_INK_H}
          rx={2}
        />
      ))}
    </g>
  );
}

function Marks(): JSX.Element {
  return (
    <g className="lc-mk">
      {MARKS.map((mark) => (
        <g key={mark.title}>
          <path d={mark.path} />
          <text x={mark.x} y={mark.y} textAnchor={mark.end ? "end" : undefined}>
            <tspan className="lc-mn">{mark.title}</tspan>
            <tspan x={mark.x} dy={16}>
              {mark.change}
            </tspan>
          </text>
        </g>
      ))}
    </g>
  );
}

interface CityProperties {
  readonly onHover: (topic: SkylineTopic) => void;
  readonly onLeave: () => void;
}

function City({ onHover, onLeave }: CityProperties): JSX.Element {
  const { columns, width, height } = picture();
  return (
    <svg
      className="lc-city"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Карта навыков: каждая клетка — навык, каждый столбик — тема"
      onPointerLeave={onLeave}
    >
      {columns.map(({ topic, index, x }) => (
        <Column
          key={topic.theme}
          topic={topic}
          index={index}
          x={x}
          height={height}
          onHover={onHover}
        />
      ))}
      <Marks />
    </svg>
  );
}

function GroundRow(): JSX.Element {
  return (
    <div className="lc-ground" aria-hidden="true">
      {GROUPS.map((group, index) => (
        <span
          key={group.name}
          style={{
            flex: `${group.topics.length * CELL_W + (index === 0 ? 0 : GROUP_GAP)} 1 0`,
            paddingLeft: index === 0 ? 0 : GROUP_GAP,
          }}
        >
          {group.name}
        </span>
      ))}
    </div>
  );
}

/**
On phones the notes over the picture become a list under it.
*/
function MarkList(): JSX.Element {
  return (
    <ul className="lc-ml">
      {MARKS.map((mark) => (
        <li key={mark.title}>
          <b>{mark.title}</b> {mark.change}
        </li>
      ))}
    </ul>
  );
}

/**
The legend under the picture.
*/
function Legend(): JSX.Element {
  return (
    <div className="lc-under">
      <span>
        <i style={{ background: SWATCH_NONE }} />
        не знаю
      </span>
      <span>
        <i style={{ background: SWATCH_HELP }} />с помощью
      </span>
      <span>
        <i style={{ background: SWATCH_ALONE }} />
        без помощи
      </span>
      <span>
        <i style={{ background: SWATCH_HARD }} />
        сложные задачи
      </span>
      <span>
        <i style={{ background: SWATCH_GROWN }} />
        выросло за полгода
      </span>
    </div>
  );
}

function MonthSwitch({
  month,
  onPick,
}: {
  readonly month: Month;
  readonly onPick: (month: Month) => void;
}): JSX.Element {
  return (
    <span className="lc-when" role="group" aria-label="Когда">
      {MONTHS.map((own) => (
        <button
          key={own.id}
          type="button"
          aria-pressed={month === own.id}
          onClick={() => {
            onPick(own.id);
          }}
        >
          {own.caption}
        </button>
      ))}
    </span>
  );
}

/**
The picture of skills: a column per topic, a cell per skill. The switch of months repaints
the grown cells, and under 47 em the four marks become a list, as the mockup does.
*/
export function Skyline(): JSX.Element {
  const [month, setMonth] = useState<Month>("december");
  const [hovered, setHovered] = useState<SkylineTopic | null>(null);
  const hide = (): void => {
    setHovered(null);
  };
  const note = hovered ? `${hovered.theme} · ${skills(cellsOf(hovered).length)}` : DEFAULT_HOVER;
  return (
    <div className="lc-picture">
      <div className={month === "june" ? "lc-june" : undefined}>
        <div className="lc-hovrow">
          <p className="lc-hov" aria-live="off">
            {note}
          </p>
          <MonthSwitch month={month} onPick={setMonth} />
        </div>
        <City onHover={setHovered} onLeave={hide} />
        <GroundRow />
        <MarkList />
      </div>
      <Legend />
    </div>
  );
}
