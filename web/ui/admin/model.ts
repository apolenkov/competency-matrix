/**
Pure helpers of the administrator screens: words, groups, comparison and score scale.
*/
import type { AdminRow, AdminSheet, Verdict } from "../../contract/admin.ts";
import type { PairedSkill, RequestState, SkillRequest, Threshold } from "../../contract/result.ts";
import type { TalkSheet } from "../../contract/talk.ts";
import type { OtherLead } from "../../contract/teams.ts";
import { type DiffFilter, isAlarm } from "./analysis-filters.ts";
import { issuedWord, type NextStep, peopleStep } from "./period-model.ts";

export {
  AGREEMENT_FILTERS,
  type AgreementFilter,
  byAgreement,
  byVerdict,
  DIFF_FILTERS,
  type DiffFilter,
  FIRST_ORDER,
  foundPeople,
  isAlarm,
  nextOrder,
  type PeopleOrder,
  type PeopleSort,
  resolveSelected,
  sortedPeople,
  VERDICT_MARK,
  VERDICT_SHORT,
  VERDICT_WORDS,
  type VerdictFilter,
} from "./analysis-filters.ts";
export {
  issuedWord,
  levelLine,
  missingPointsNote,
  type NextStep,
  peopleStep,
  pointsPromise,
  readPageParameter,
  summedUpLine,
} from "./period-model.ts";
export {
  type AnalysisAddress,
  analysisHref,
  FIRST_VIEW,
  isFirstView,
  listHref,
  parseDiff,
  parseView,
  type Query,
  type ViewState,
} from "./view-address.ts";

const TENTHS = 10;
const TOP_POINTS = 1000;
const PERCENT = 100;
const NOTHING = "—";

export type TeamRow = AdminSheet["teams"][number];
export type ReviewerRow = AdminSheet["reviewers"][number];

/**
Why the check is not with the tech lead of the team: it belongs to the assessment and keeps its reviewer.
*/
export function otherLeadNote({ teamName, leadName }: OtherLead): string {
  return `Проверяющий закреплён на эту оценку. Лид команды «${teamName}» — ${leadName}`;
}

const PLURAL = new Intl.PluralRules("ru");

export function personWord(count: number): string {
  const rule = PLURAL.select(count);
  if (rule === "one") return "человек";
  return rule === "few" ? "человека" : "человек";
}

/**
The word for people in the genitive, after "of" and "checks": the singular for 1 and 21, the plural for 2 and 5.
*/
export function ofPersonWord(count: number): string {
  return PLURAL.select(count) === "one" ? "человека" : "человек";
}

export function formatPoints(points: number): string {
  return (Math.round(points * TENTHS) / TENTHS).toFixed(1).replace(".", ",");
}

export function teamOfReviewer(teams: readonly TeamRow[], personId: string): TeamRow | undefined {
  return teams.find((team) => team.memberIds.includes(personId) || team.leadId === personId);
}

export function teamNameOf(teams: readonly TeamRow[], personId: string): string {
  return teamOfReviewer(teams, personId)?.name ?? "Без команды";
}

/**
An action of the screen is not accepted while another one runs or while fresh data is on its way.
*/
export function isActionBusy(isRunning: boolean, isRefreshing: boolean): boolean {
  return isRunning || isRefreshing;
}

export function canBeginAction(isBusy: boolean): boolean {
  return !isBusy;
}

export interface PairStats {
  readonly compared: number;
  readonly equal: number;
  readonly selfAbove: number;
  readonly leadAbove: number;
}

function isCompared(skill: PairedSkill): boolean {
  return skill.self !== null && skill.lead !== null;
}

export function pairStats(skills: readonly PairedSkill[]): PairStats {
  const compared = skills.filter((skill) => isCompared(skill));
  const equal = compared.filter(({ self, lead }) => self === lead).length;
  const selfAbove = compared.filter(
    ({ self, lead }) => self !== null && lead !== null && self > lead,
  ).length;
  return {
    compared: compared.length,
    equal,
    selfAbove,
    leadAbove: compared.length - equal - selfAbove,
  };
}

/**
What the score says at once about the two ratings; nothing while there is nothing to compare.
*/
export function pairLine({ compared, equal }: PairStats): string {
  if (compared === 0) return "";
  const apart = compared - equal;
  if (apart === 0) return "Оценки совпали";
  const verb = PLURAL.select(apart) === "one" ? "Разошлась" : "Разошлись";
  return `${verb} ${String(apart)} из ${String(compared)}`;
}

export function differenceText(skill: PairedSkill): string {
  if (skill.self === null || skill.lead === null) return NOTHING;
  const diff = skill.self - skill.lead;
  if (diff === 0) return "совпало";
  return diff > 0 ? `+${String(diff)} · себе выше` : `−${String(-diff)} · лид выше`;
}

function isDifference(skill: PairedSkill): boolean {
  return skill.self !== null && skill.lead !== null && skill.self !== skill.lead;
}

export interface SkillTopic {
  readonly topic: string;
  readonly skills: readonly PairedSkill[];
}

export function skillTopics(
  skills: readonly PairedSkill[],
  isOnlyDiff: boolean,
): readonly SkillTopic[] {
  const rows = isOnlyDiff ? skills.filter((skill) => isDifference(skill)) : skills;
  return groupedByTopic(rows);
}

/**
Both sides have answered by the time the comparison shows, so what is missing is a number, not an answer.
*/
export const NOTHING_TO_COMPARE = "Нет числовых оценок для сравнения.";

export function hasOpenAdminRequest(requests: readonly SkillRequest[], skillId: string): boolean {
  return requests.some(
    (request) => request.byAdmin && request.skillId === skillId && request.state === "accepted",
  );
}

export function employeeRequests(requests: readonly SkillRequest[]): readonly SkillRequest[] {
  return requests.filter((request) => !request.byAdmin);
}

export function skillRequest(
  requests: readonly SkillRequest[],
  skillId: string,
): SkillRequest | undefined {
  return requests.find(
    (request) =>
      !request.byAdmin &&
      request.skillId === skillId &&
      (request.state === "asked" || request.state === "accepted"),
  );
}

const REQUEST_STATES: Readonly<Record<RequestState, string>> = {
  asked: "Ждёт ответа",
  accepted: "Принята, нужен новый итог",
  declined: "Отклонена",
  settled: "Закрыта новым итогом",
};

/**
A closed assessment takes neither an answer nor a new result, so nothing is promised there.
*/
const CLOSED_REQUEST_STATES: Readonly<Record<RequestState, string>> = {
  ...REQUEST_STATES,
  asked: "Без ответа",
  accepted: "Принята",
};

export function requestStateText(state: RequestState, isClosed: boolean): string {
  return (isClosed ? CLOSED_REQUEST_STATES : REQUEST_STATES)[state];
}

export interface ScorePart {
  readonly from: number;
  readonly to: number;
  readonly fill: number;
  readonly width: number;
}

function partOf(points: number, bounds: { readonly from: number; readonly to: number }): ScorePart {
  const span = bounds.to - bounds.from;
  const ratio = span <= 0 ? 0 : (points - bounds.from) / span;
  const fill = Math.min(1, Math.max(0, ratio));
  return {
    from: bounds.from,
    to: bounds.to,
    fill,
    width: (span / TOP_POINTS) * PERCENT,
  };
}

export function scoreParts(points: number, thresholds: readonly Threshold[]): readonly ScorePart[] {
  const edges = thresholds.map(({ from }) => from).toSorted((left, right) => left - right);
  const starts = edges[0] === 0 ? edges : [0, ...edges];
  const ends = [...starts.slice(1), TOP_POINTS];
  return starts
    .map((from, index) => partOf(points, { from, to: ends[index] ?? TOP_POINTS }))
    .filter((part) => part.to > part.from);
}

export interface LevelZone {
  readonly level: string;
  readonly from: number;
  readonly to: number;
}

/**
The points scale as the catalogue cuts it: every level owns the stretch from its own bound
up to the next, the last one up to the top. The numbers of the mock-up are never used.
*/
export function levelZones(thresholds: readonly Threshold[]): readonly LevelZone[] {
  const sorted = thresholds.toSorted((left, right) => left.from - right.from);
  return sorted.map(({ level, from }, index) => ({
    level,
    from,
    to: sorted[index + 1]?.from ?? TOP_POINTS,
  }));
}

/*
Two level names closer than this many points run into each other on a phone.
*/
const AXIS_ROOM = 300;

export function axisLevels(zones: readonly LevelZone[], own: string): readonly LevelZone[] {
  const index = zones.findIndex((zone) => zone.level === own);
  const [mine, next] = zones.slice(Math.max(0, index));
  if (mine === undefined) return [];
  return next !== undefined && next.from - mine.from >= AXIS_ROOM ? [mine, next] : [mine];
}

export function bandOf(zones: readonly LevelZone[], level: string): LevelZone | null {
  return zones.find((zone) => zone.level === level) ?? null;
}

/**
The place on the points scale, in percent: the whole width is 1000 points.
*/
export function scalePct(points: number): number {
  return (points / TOP_POINTS) * PERCENT;
}

/**
The first letter in upper case, for a short note that stands alone in a cell.
*/
export function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
The grade under the name. A closed assessment is compared with the grade of today, and says so.
*/
export function hrGrade(grade: string, isClosed: boolean): string {
  return `Грейд HR${isClosed ? " сейчас" : ""} · ${grade}`;
}

/**
The grade inside a phrase: the short word while the assessment is open.
*/
export function gradeWords(grade: string, isClosed: boolean): string {
  return isClosed ? hrGrade(grade, isClosed) : `Грейд ${grade}`;
}

/**
The one line of the person head: what the HR grade asks against what the skills gave.
Empty where the screen has nothing to compare yet; the wait word covers such a person.
*/
export function agreementLine(row: AdminRow, isClosed: boolean): string {
  if (row.points === null) return "";
  if (row.isLevelMissing === true) return "Не удалось найти уровень грейда в шкале этой оценки.";
  if (row.level === null) return `Балл посчитан: ${formatPoints(row.points)}`;
  if (row.verdict === "match") return `Грейд и навыки совпали: ${row.level}`;
  return row.grade === null
    ? `По навыкам: ${row.level}`
    : `${gradeWords(row.grade, isClosed)}, по навыкам ${row.level}`;
}

/**
The verdict as a call with its proof: the score and the bound of points it is measured by.
*/
export interface GradeCall {
  readonly title: string;
  readonly proof: string;
}

const CALL_TITLE: Readonly<Record<Verdict, string>> = {
  above: "Навыки выше грейда, пересмотрите грейд",
  below: "Навыки ниже грейда, пересмотрите грейд",
  match: "Грейд и навыки совпали",
};

function gradeProof({ grade, level, verdict }: AdminRow, isClosed: boolean): string {
  const words = gradeWords(grade ?? "", isClosed);
  if (verdict === "match") return isClosed ? `${words}. ` : "";
  const skills = level === null ? "" : `, по навыкам ${level}`;
  return `${words}${skills}. `;
}

function gradeBound({ verdict, gradeLevel, level }: AdminRow, zones: readonly LevelZone[]): string {
  // Skills below the grade are measured by what the grade asks, the others by the level reached.
  const bound = verdict === "below" ? gradeLevel : level;
  const zone = zones.find((item) => item.level === bound);
  return zone === undefined ? "" : `, ${zone.level} начинается с ${String(zone.from)}`;
}

export function gradeCall(
  row: AdminRow,
  zones: readonly LevelZone[],
  isClosed: boolean,
): GradeCall | null {
  const { verdict, points } = row;
  if (verdict === null || points === null) return null;
  if (verdict !== "match" && !isAlarm(row)) return null;
  const proof = `${gradeProof(row, isClosed)}Балл ${formatPoints(points)}${gradeBound(row, zones)}.`;
  return { title: CALL_TITLE[verdict], proof };
}

/**
How far the self mark stands above the lead's; null while either mark is missing.
*/
function diffStep(skill: PairedSkill): number | null {
  return skill.self === null || skill.lead === null ? null : skill.self - skill.lead;
}

function stepText(step: number): string {
  return String(Math.round(step * TENTHS) / TENTHS).replace(".", ",");
}

/**
The difference as a phrase of the analysis: how much higher the mark stands and on which side.
*/
export function diffWords(skill: PairedSkill): string {
  const step = diffStep(skill);
  if (step === null) return NOTHING;
  if (step === 0) return "совпало";
  return step > 0 ? `себе выше на ${stepText(step)}` : `лид выше на ${stepText(-step)}`;
}

function groupedByTopic(rows: readonly PairedSkill[]): readonly SkillTopic[] {
  const names = [...new Set(rows.map(({ topic }) => topic))];
  return names.map((topic) => ({
    topic,
    skills: rows.filter((skill) => skill.topic === topic),
  }));
}

function isInFilter(skill: PairedSkill, filter: DiffFilter): boolean {
  if (filter === "all") return true;
  const step = diffStep(skill);
  return step !== null && step !== 0 && (filter === "diff" || (filter === "self") === step > 0);
}

/**
The skills of the chosen filter, held together by topic.
*/
export function topicGroups(
  skills: readonly PairedSkill[],
  filter: DiffFilter,
): readonly SkillTopic[] {
  return groupedByTopic(skills.filter((skill) => isInFilter(skill, filter)));
}

/**
The talk as the server gave it: open with its sheet or closed for this viewer.
*/
export type TalkAccess =
  | {
      readonly kind: "open";
      readonly sheet: TalkSheet;
      /**
      The results are summed up: the talk is only read.
      */
      readonly isClosed: boolean;
    }
  | { readonly kind: "unavailable" };

/**
Whether the screen offers the actions of the talk.
*/
export function canActInTalk(talk: TalkAccess): boolean {
  return talk.kind === "open" && !talk.isClosed;
}

/**
Whether the result stands issued with nothing new to add. A closed period takes no issue, so there the
stage tells whether there has been one.
*/
export function isDealShown(talk: TalkAccess, stage: AdminRow["stage"]): boolean {
  const isSettled = talk.kind === "open" && !talk.sheet.canIssue;
  return isSettled && (!talk.isClosed || issuedWord(stage) !== null);
}

export function productLine({ points, seniorProducts }: AdminRow): string {
  return points !== null && seniorProducts?.length
    ? `Продуктовый сеньор: ${seniorProducts.join(", ")}`
    : "";
}

/**
What an empty screen says and the single step it offers: the word of what happened, the word of
the button and the address that button opens.
*/
export interface EmptyStep extends NextStep {
  readonly note: string;
}

/**
The analysis without people: the administrator adds people in the teams, and with no period at
all the same administrator opens the period on the period screen.
*/
export function emptyAnalysisStep(period: AdminSheet["period"]): EmptyStep {
  return {
    note: period === null ? "Сейчас оценки не собирают." : "Людей для анализа пока нет.",
    ...peopleStep(period),
  };
}

/**
The lead's team empty: people appear when the administrator puts them into teams, and the lead
holds the next thing to do — their own self-rating.
*/
export function emptyTeamStep(): EmptyStep {
  return {
    note: "Пока никого. Людей в команды добавляет администратор.",
    label: "Моя самооценка",
    href: "/my/rating",
  };
}
