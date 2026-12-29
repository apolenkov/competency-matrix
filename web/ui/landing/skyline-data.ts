/**
Illustrative progress for a fictional library team.
*/
/**
One cell of the picture: a level of December, or `g` for a cell that grew since June.
*/
export type Cell = "0" | "1" | "2" | "3" | "g";

export interface SkylineTopic {
  /**
  Label for an illustrated topic.
  */
  readonly theme: string;
  /**
  Cells of the column from the bottom up, five numbers in a row: of level 3, of level 2,
  of level 1, grown, of level 0.
  */
  readonly counts: string;
}

export interface SkylineGroup {
  readonly name: string;
  readonly topics: readonly SkylineTopic[];
}

export interface SkylineMark {
  /**
  Topic whose column the mark points at.
  */
  readonly theme: string;
  /**
  Line from the label to the column, in the coordinates of the picture.
  */
  readonly path: string;
  readonly x: number;
  readonly y: number;
  /**
  True when the label ends at `x` instead of starting there.
  */
  readonly end: boolean;
  readonly title: string;
  readonly change: string;
}

export const CELL_W = 24;
export const CELL_H = 11;
export const GROUP_GAP = 14;

export const GROUPS: readonly SkylineGroup[] = [
  {
    name: "Работа с читателями",
    topics: [
      { theme: "Поиск", counts: "1 1 0 1 0" },
      { theme: "Описание", counts: "0 1 1 1 0" },
      { theme: "Выдача", counts: "0 2 1 1 2" },
      { theme: "Возврат", counts: "1 1 0 1 0" },
      { theme: "Списки", counts: "1 0 0 1 0" },
      { theme: "Заказы", counts: "0 1 1 1 0" },
      { theme: "Продление", counts: "0 1 0 1 0" },
      { theme: "Справки", counts: "0 1 1 0 1" },
      { theme: "Помощь", counts: "0 1 2 1 2" },
    ],
  },
  {
    name: "Описание книг",
    topics: [
      { theme: "Каталог", counts: "4 3 3 2 6" },
      { theme: "Опись", counts: "5 6 5 4 11" },
      { theme: "Жанры", counts: "0 2 1 1 2" },
      { theme: "Редакции", counts: "1 1 0 0 1" },
      { theme: "Переводы", counts: "1 1 1 0 1" },
      { theme: "Аннотации", counts: "0 1 1 1 1" },
    ],
  },
  {
    name: "Уход за книгами",
    topics: [
      { theme: "Хранение", counts: "5 6 4 3 8" },
      { theme: "Переплёт", counts: "3 5 3 2 6" },
      { theme: "Ремонт", counts: "0 1 1 1 2" },
      { theme: "Архив", counts: "0 2 1 1 4" },
    ],
  },
  {
    name: "Мероприятия",
    topics: [
      { theme: "Фонд", counts: "1 3 4 3 11" },
      { theme: "Выставки", counts: "0 0 0 0 1" },
      { theme: "Клубы", counts: "0 0 1 0 0" },
    ],
  },
  {
    name: "Просвещение",
    topics: [
      { theme: "Встречи", counts: "2 3 1 2 3" },
      { theme: "Подборки", counts: "1 1 1 1 1" },
      { theme: "Чтения", counts: "0 1 1 1 0" },
      { theme: "Экскурсии", counts: "0 2 1 1 2" },
      { theme: "Лекции", counts: "0 0 1 0 1" },
      { theme: "Плакаты", counts: "2 1 0 0 0" },
      { theme: "Афиши", counts: "2 2 1 1 4" },
    ],
  },
];

export const MARKS: readonly SkylineMark[] = [
  {
    theme: "Поиск",
    path: "M12 276V309",
    x: 2,
    y: 254,
    end: false,
    title: "Поиск",
    change: "с помощью → без помощи",
  },
  {
    theme: "Каталог",
    path: "M206 216H230",
    x: 202,
    y: 212,
    end: true,
    title: "Каталог",
    change: "с помощью → без помощи",
  },
  {
    theme: "Хранение",
    path: "M418 30H411.5V163",
    x: 422,
    y: 28,
    end: false,
    title: "Хранение",
    change: "без помощи → сложные задачи",
  },
  {
    theme: "Фонд",
    path: "M519 236L536 196",
    x: 532,
    y: 176,
    end: false,
    title: "Фонд",
    change: "не знаю → с помощью",
  },
];

/*
The four topics the marks name keep their June level in the text of the mark;
every other topic takes the level of its own number.
*/
const JUNE_VARIANTS: Readonly<Record<string, number>> = { 0: 1, 9: 1, 15: 2, 19: 0 };
const VARIANT_CYCLE = 3;

/**
June level of the grown cells of a topic, by the number of the topic across the whole picture.
*/
export function grownVariant(index: number): number {
  return JUNE_VARIANTS[String(index)] ?? index % VARIANT_CYCLE;
}

/**
Topics of every group, in the order of the picture.
*/
export function allTopics(): readonly SkylineTopic[] {
  return GROUPS.flatMap((group) => [...group.topics]);
}

function line(cell: Cell, count: number): Cell[] {
  return Array.from({ length: count }, () => cell);
}

/**
Cells of a topic from the bottom of its column up, as the counts give them.
*/
export function cellsOf(topic: SkylineTopic): readonly Cell[] {
  const parts = topic.counts.split(" ").map(Number);
  const levels: readonly Cell[] = ["3", "2", "1", "g", "0"];
  return levels.flatMap((cell, place) => [...line(cell, parts[place] ?? 0)]);
}
