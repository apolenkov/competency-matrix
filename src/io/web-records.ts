// Database records of the web assessment converted from the workbook model.
import { required } from "../logic/required.ts";
import {
  type Assessment,
  assessmentKey,
  type Competency,
  type Employee,
  LEVEL_NAMES,
  type MatrixData,
  MAX_RATING,
} from "../logic/unified-model.ts";
import { validateMatrix } from "../logic/validate-matrix.ts";
import { ROLES } from "./catalog-files.ts";
import { decodeBookNote, hasUnlabeledSelfLines } from "./web-notes.ts";

export type RatingSide = "SELF" | "LEAD";

export interface PersonRecord {
  readonly bookId: string;
  readonly name: string;
  readonly role: string | null;
  readonly assignedLevel: string;
}

export interface PeriodCatalog {
  readonly roles: readonly string[];
  readonly thresholds: readonly number[];
  readonly skills: readonly Competency[];
}

export interface PeriodRecord {
  readonly code: number;
  readonly catalog: PeriodCatalog;
}

export interface ReviewRecord {
  readonly periodCode: number;
  readonly personBookId: string;
  readonly role: string;
  readonly assignedLevel: string;
}

export interface RatingRecord {
  readonly periodCode: number;
  readonly personBookId: string;
  readonly skillId: string;
  readonly side: RatingSide;
  readonly value: number | null;
  readonly cannotRate: boolean;
  readonly note: string;
}

export interface WorkbookRecords {
  readonly persons: PersonRecord[];
  readonly periods: PeriodRecord[];
  readonly reviews: ReviewRecord[];
  readonly ratings: RatingRecord[];
}

export interface LoadSummary {
  // People with an empty role stay in persons without a review.
  readonly peopleWithoutRole: number;
  // The workbook source column has no database field; non-empty values are counted as lost.
  readonly lostSources: number;
  // SELF notes with lines that carry no label: those lines may be a lead's text an
  // employee would see, so the load report lists their count and positions for a check.
  readonly selfUnlabeledNotes: number;
  readonly selfUnlabeledNotePositions: readonly number[];
}

export interface LoadedWorkbookRecords extends WorkbookRecords {
  readonly summary: LoadSummary;
}

interface SideEntry {
  readonly side: RatingSide;
  readonly value: number | null;
  readonly cannotRate: boolean;
  readonly note: string;
}

const CORPORATE_BLOCK = "Корп.системы";
const LOAD_REFUSED = "Загрузка отклонена: ";
const RATING_RANGE = "оценка вне диапазона 0–3";
const ROLE_LIST = "роль сотрудника вне списка ролей";
const LEVEL_LIST = "уровень сотрудника вне списка уровней";
const EMPTY_NAME = "не заполнено имя сотрудника";
const AMBIGUOUS_NOTE = "примечание без префикса метода нельзя отнести к одной стороне";
const SELF: RatingSide = "SELF";
const LEAD: RatingSide = "LEAD";

function positionsInData(positions: readonly number[]): string {
  if (positions.length === 0) return "позиций в данных нет";
  const list = positions.join(", ");
  return positions.length === 1 ? `позиция в данных ${list}` : `позиции в данных ${list}`;
}

function positionsWithCount(positions: readonly number[]): string {
  return `позиций: ${positions.length} (${positionsInData(positions)})`;
}

function positionsOf<T>(items: readonly T[], isMatch: (item: T) => boolean): number[] {
  return items.flatMap((item, index) => (isMatch(item) ? index + 1 : []));
}

function refuse(reason: string, positions: readonly number[]): never {
  throw new Error(`${LOAD_REFUSED}${reason} — ${positionsWithCount(positions)}`);
}

function duplicatePositions<T>(items: readonly T[], keyOf: (item: T) => string): number[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = keyOf(item);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return positionsOf(items, (item) => (counts.get(keyOf(item)) ?? 0) > 1);
}

function cloneSkill(skill: Competency): Competency {
  return { ...skill, weights: [...skill.weights] };
}

function catalogOf(data: MatrixData): PeriodCatalog {
  return {
    roles: [...ROLES],
    thresholds: [...data.thresholds],
    skills: data.skills.map((skill) => cloneSkill(skill)),
  };
}

function periodCodesOf(data: MatrixData): number[] {
  return [...new Set(data.assessments.map(({ period }) => period))].toSorted((a, b) => a - b);
}

function personOf(employee: Employee): PersonRecord {
  return {
    bookId: employee.id,
    name: employee.name,
    role: employee.role === "" ? null : employee.role,
    assignedLevel: employee.currentLevel,
  };
}

function reviewsOf(data: MatrixData, codes: readonly number[]): ReviewRecord[] {
  const assessed = data.employees.filter(({ role }) => role !== "");
  return codes.flatMap((periodCode) =>
    assessed.map(({ id, role, currentLevel }) => ({
      periodCode,
      personBookId: id,
      role,
      assignedLevel: currentLevel,
    })),
  );
}

function ratingOf(row: Assessment, entry: SideEntry): RatingRecord {
  return {
    periodCode: row.period,
    personBookId: row.employeeId,
    skillId: row.skillId,
    ...entry,
  };
}

// An empty rating without a note has no Rating row; a note-only row keeps its text.
function ratingsOfRow(row: Assessment): RatingRecord[] {
  const note = required(decodeBookNote(row.note, row.self !== null, row.lead !== null));
  const self =
    row.self === null && note.selfNote === ""
      ? []
      : [ratingOf(row, { side: SELF, value: row.self, cannotRate: false, note: note.selfNote })];
  const lead =
    row.lead === null && note.leadNote === "" && !note.cannotRate
      ? []
      : [
          ratingOf(row, {
            side: LEAD,
            value: row.lead,
            cannotRate: note.cannotRate,
            note: note.leadNote,
          }),
        ];
  return [...self, ...lead];
}

function checkSkills(data: MatrixData): void {
  const excluded = positionsOf(data.skills, ({ sourceBlock }) => sourceBlock === CORPORATE_BLOCK);
  const allowed = new Set(
    data.skills.filter(({ sourceBlock }) => sourceBlock !== CORPORATE_BLOCK).map(({ id }) => id),
  );
  const unknown = positionsOf(data.assessments, ({ skillId }) => !allowed.has(skillId));
  if (excluded.length === 0 && unknown.length === 0) return;
  throw new Error(
    `${LOAD_REFUSED}навык не принимается чтением или каталогом — навыков: ${excluded.length} ` +
      `(${positionsInData(excluded)}), строк оценок: ${unknown.length} (${positionsInData(unknown)})`,
  );
}

function hasRatingOrNote({ self, lead, note }: Assessment): boolean {
  return self !== null || lead !== null || note !== "";
}

function checkEmptyRoles(data: MatrixData): void {
  const withoutRole = new Set(data.employees.filter(({ role }) => role === "").map(({ id }) => id));
  if (withoutRole.size === 0) return;
  const isMatching = (row: Assessment): boolean =>
    withoutRole.has(row.employeeId) && hasRatingOrNote(row);
  const rows = positionsOf(data.assessments, isMatching);
  if (rows.length === 0) return;
  const offenders = new Set(
    data.assessments.filter((row) => isMatching(row)).map(({ employeeId }) => employeeId),
  );
  refuse(`у сотрудника без роли есть оценки или примечания (сотрудников: ${offenders.size})`, rows);
}

function isValidChoice(value: string, choices: readonly string[]): boolean {
  return value === "" || choices.includes(value);
}

function checkEmployees(data: MatrixData): void {
  const badRoles = positionsOf(data.employees, ({ role }) => !isValidChoice(role, ROLES));
  if (badRoles.length > 0) refuse(ROLE_LIST, badRoles);
  const badLevels = positionsOf(
    data.employees,
    ({ currentLevel }) => !isValidChoice(currentLevel, LEVEL_NAMES),
  );
  if (badLevels.length > 0) refuse(LEVEL_LIST, badLevels);
  const nameless = positionsOf(data.employees, ({ name }) => name.trim() === "");
  if (nameless.length > 0) refuse(EMPTY_NAME, nameless);
}

function isRating(value: number | null): boolean {
  return value === null || (Number.isFinite(value) && value >= 0 && value <= MAX_RATING);
}

function checkAssessmentRatings(rows: readonly Assessment[]): void {
  const bad = positionsOf(rows, ({ self, lead }) => !isRating(self) || !isRating(lead));
  if (bad.length > 0) refuse(RATING_RANGE, bad);
}

function checkNotes(rows: readonly Assessment[]): void {
  const bad = positionsOf(
    rows,
    ({ note, self, lead }) => decodeBookNote(note, self !== null, lead !== null) === null,
  );
  if (bad.length > 0) refuse(AMBIGUOUS_NOTE, bad);
}

function checkDuplicateAssessments(rows: readonly Assessment[]): void {
  const duplicates = duplicatePositions(rows, assessmentKey);
  if (duplicates.length > 0) refuse("повторяющаяся строка оценки", duplicates);
}

function loadSummary(data: MatrixData): LoadSummary {
  const unlabeledSelf = positionsOf(data.assessments, ({ note }) => hasUnlabeledSelfLines(note));
  return {
    peopleWithoutRole: data.employees.filter(({ role }) => role === "").length,
    lostSources: data.assessments.filter(({ source }) => source !== "").length,
    selfUnlabeledNotes: unlabeledSelf.length,
    selfUnlabeledNotePositions: unlabeledSelf,
  };
}

export function workbookToRecords(data: MatrixData): LoadedWorkbookRecords {
  checkSkills(data);
  checkEmptyRoles(data);
  checkEmployees(data);
  checkAssessmentRatings(data.assessments);
  checkNotes(data.assessments);
  checkDuplicateAssessments(data.assessments);
  validateMatrix(data, ROLES);
  const periods = periodCodesOf(data);
  return {
    persons: data.employees.map((employee) => personOf(employee)),
    periods: periods.map((code) => ({ code, catalog: catalogOf(data) })),
    reviews: reviewsOf(data, periods),
    ratings: data.assessments.flatMap((row) => ratingsOfRow(row)),
    summary: loadSummary(data),
  };
}
