/**
The words and numbers of «why this percent»: the server counts, here they only become text.
*/
import type { SkillReason, TopicReason } from "../../../src/logic/review/role-reasons.ts";
import type { ComparedRole } from "../../contract/admin.ts";
import { RATINGS } from "../../contract/sheet.ts";
import { formatPoints } from "./model.ts";

const HUNDREDTHS_IN_PERCENT = 100;
const PERCENT_DIGITS = 2;
const MOST_NAMED = 3;
const PERCENT = 100;
const NBSP = "\u{A0}";
/**
Keeps the sign on the line of its number.
*/
const SIGN = `${NBSP}%`;

/**
Two decimals everywhere: numbers that stand side by side keep one width, and the second one carries a fraction of
a point near a bound.
*/
function numberText(hundredths: number): string {
  if (hundredths === 0) return "0";
  const value = hundredths / HUNDREDTHS_IN_PERCENT;
  return value.toFixed(PERCENT_DIGITS).replace(".", ",");
}

export function shareText(hundredths: number): string {
  return `${numberText(hundredths)}${SIGN}`;
}

/**
What a topic gave out of what it could give.
*/
export function topicText({ gained, possible }: Pick<TopicReason, "gained" | "possible">): string {
  return `${numberText(gained)} из ${shareText(possible)}`;
}

export function gainedText({ gained }: Pick<SkillReason, "gained">): string {
  return gained === 0 ? shareText(0) : `+${shareText(gained)}`;
}

function missingOf({ gained, possible }: Pick<SkillReason, "gained" | "possible">): number {
  return Math.max(0, possible - gained);
}

export function missingText(skill: Pick<SkillReason, "gained" | "possible">): string {
  const missing = missingOf(skill);
  return missing === 0 ? "" : `не хватает ${shareText(missing)}`;
}

/**
The word of the mark that counts. A workbook of an earlier period may hold a fraction, and a fraction
has no word of its own.
*/
export function markWord(mark: number | null, words: Readonly<Record<number, string>>): string {
  if (mark === null) return "нет ответа";
  const rating = RATINGS.find((value) => value === mark);
  return (rating === undefined ? undefined : words[rating]) ?? `оценка ${formatPoints(mark)}`;
}

type Percent = Pick<ComparedRole, "percentage">;

/**
The percent of the role as the server counted it; without a single answer there is none, not a zero.
*/
export function percentText({ percentage }: Percent): string {
  return percentage === null ? "" : shareText(percentage * HUNDREDTHS_IN_PERCENT);
}

const NOT_ALL_RATED = "не всё оценено";
type RoleLine = Omit<ComparedRole, "roleName" | "points" | "reasons">;

/**
The level of the role, or why there is none: a blank among the answers, else the reason of the server.
*/
export function levelWord({ percentage, level, levelReason, meetsMinimum }: RoleLine): string {
  if (percentage === null) return "не оценено";
  return level ?? (meetsMinimum === null ? NOT_ALL_RATED : (levelReason ?? ""));
}

/**
The note beside the name. A level already named with some answers missing says so here.
*/
export function levelNote({ percentage, level, meetsMinimum }: RoleLine): string {
  if (meetsMinimum === false) return "ниже минимума";
  return meetsMinimum === null && percentage !== null && level !== null ? NOT_ALL_RATED : "";
}

/**
The strongest role first; the roles without a single answer stand last. Among equal ones the own role leads.
*/
export function rolesInOrder<T extends Percent & { readonly roleName: string }>(
  roles: readonly T[],
  ownRole: string,
): T[] {
  const own = (role: T): number => Number(role.roleName === ownRole);
  return roles.toSorted(
    (left, right) => (right.percentage ?? -1) - (left.percentage ?? -1) || own(right) - own(left),
  );
}

type Measure = (skill: SkillReason) => number;

/**
A skill named on top with its share.
*/
export interface Leader {
  readonly id: string;
  readonly name: string;
  readonly share: string;
}

function leaders(topics: readonly TopicReason[], measure: Measure): Leader[] {
  return topics
    .flatMap(({ skills }) => skills)
    .filter((skill) => measure(skill) > 0)
    .toSorted((a, b) => measure(b) - measure(a))
    .slice(0, MOST_NAMED)
    .map((skill) => ({
      id: skill.id,
      name: skill.name,
      share: shareText(measure(skill)),
    }));
}

/**
The three skills that gave the most, each with its share.
*/
export function mostGained(topics: readonly TopicReason[]): Leader[] {
  return leaders(topics, ({ gained }) => gained);
}

/**
The three skills whose higher mark would add the most.
*/
export function mostMissing(topics: readonly TopicReason[]): Leader[] {
  return leaders(topics, missingOf);
}

export interface TopicBar {
  /**
  The length of the track in percent of the row: the heaviest topic takes the whole of it.
  */
  readonly track: number;
  /**
  The filled part of the track, in percent of the track.
  */
  readonly fill: number;
}

export function topicBar(topic: TopicReason, topics: readonly TopicReason[]): TopicBar {
  const heaviest = Math.max(...topics.map(({ possible }) => possible));
  return {
    track: heaviest === 0 ? 0 : (topic.possible / heaviest) * PERCENT,
    fill: topic.possible === 0 ? 0 : (topic.gained / topic.possible) * PERCENT,
  };
}
