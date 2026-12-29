// Compares the workbook from a file with the assessment rebuilt from the database.
import { isDeepStrictEqual } from "node:util";

import { ROLES } from "../../../src/io/catalog-files.ts";
import type {
  PersonRecord,
  RatingRecord,
  RatingSide,
  ReviewRecord,
  WorkbookRecords,
} from "../../../src/io/web-records.ts";
import { evaluateRole } from "../../../src/logic/evaluate-role.ts";
import { required } from "../../../src/logic/required.ts";
import {
  type Assessment,
  type Employee,
  hasRoleWeights,
  type MatrixData,
} from "../../../src/logic/unified-model.ts";

export const VERIFY_FAILED = "Сверка базы с книгой не пройдена: ";

interface RatingCounts {
  readonly rows: number;
  readonly ratings: number;
  readonly notes: number;
}

interface EvaluationTally {
  readonly checks: number;
  readonly mismatches: number;
}

interface RoleQuery {
  readonly period: number;
  readonly employeeId: string;
  readonly role: number;
}

function periodCodes(book: MatrixData): number[] {
  return [...new Set(book.assessments.map(({ period }) => period))].toSorted((a, b) => a - b);
}

function assessedEmployeeIds(book: MatrixData): string[] {
  return book.employees.filter(({ role }) => role !== "").map(({ id }) => id);
}

// The assessment stored in the records for one period, rebuilt only for the score comparison;
// notes play no part in scores, so a damaged record fails the record comparison instead.
function valuesOfPeriod(
  ratings: readonly RatingRecord[],
  period: number,
): Map<string, number | null> {
  const values = new Map<string, number | null>();
  for (const rating of ratings) {
    if (rating.periodCode === period) {
      values.set(JSON.stringify([rating.personBookId, rating.skillId, rating.side]), rating.value);
    }
  }
  return values;
}

function restoredEmployees(
  assessed: readonly ReviewRecord[],
  people: ReadonlyMap<string, PersonRecord>,
): Employee[] {
  return assessed.map(({ personBookId, role, assignedLevel }) => ({
    id: personBookId,
    name: people.get(personBookId)?.name ?? "",
    role,
    currentLevel: assignedLevel,
  }));
}

function restoredAssessment(
  { persons, periods, reviews, ratings }: WorkbookRecords,
  period: number,
): MatrixData {
  const matches = periods.filter(({ code }) => code === period);
  if (matches.length !== 1) throw new Error(`Период ${period} не найден или повторяется`);
  const { catalog } = required(matches[0]);
  const people = new Map(persons.map((person) => [person.bookId, person]));
  const assessed = reviews.filter(({ periodCode }) => periodCode === period);
  const values = valuesOfPeriod(ratings, period);
  const valueOf = (personBookId: string, skillId: string, side: RatingSide): number | null =>
    values.get(JSON.stringify([personBookId, skillId, side])) ?? null;
  const assessments: Assessment[] = assessed.flatMap((review) =>
    catalog.skills.map(({ id }) => ({
      period,
      employeeId: review.personBookId,
      skillId: id,
      self: valueOf(review.personBookId, id, "SELF"),
      lead: valueOf(review.personBookId, id, "LEAD"),
      note: "",
      source: "",
    })),
  );
  return {
    skills: catalog.skills.map((skill) => ({ ...skill, weights: [...skill.weights] })),
    employees: restoredEmployees(assessed, people),
    assessments,
    thresholds: [...catalog.thresholds],
  };
}

function evaluationRoles(...data: readonly MatrixData[]): number[] {
  return ROLES.map((_name, role) => role).filter((role) =>
    data.every(({ skills }) => hasRoleWeights(skills, role)),
  );
}

function evaluationTally(book: MatrixData, restored: MatrixData, period: number): EvaluationTally {
  const known = new Set(restored.employees.map(({ id }) => id));
  const queries = assessedEmployeeIds(book).flatMap((employeeId) =>
    evaluationRoles(book, restored).map((role) => ({ period, employeeId, role })),
  );
  const mismatches = queries.filter(
    (query: RoleQuery) =>
      !known.has(query.employeeId) ||
      !isDeepStrictEqual(evaluateRole(book, query), evaluateRole(restored, query)),
  ).length;
  return { checks: queries.length, mismatches };
}

function missingEvaluation(book: MatrixData): EvaluationTally {
  const checks = assessedEmployeeIds(book).length * evaluationRoles(book).length;
  return { checks, mismatches: checks === 0 ? 1 : checks };
}

function evaluationForPeriod(
  book: MatrixData,
  records: WorkbookRecords,
  period: number,
): EvaluationTally {
  try {
    return evaluationTally(book, restoredAssessment(records, period), period);
  } catch {
    return missingEvaluation(book);
  }
}

function evaluationSummary(book: MatrixData, records: WorkbookRecords): EvaluationTally {
  let total: EvaluationTally = { checks: 0, mismatches: 0 };
  for (const period of periodCodes(book)) {
    const part = evaluationForPeriod(book, records, period);
    total = {
      checks: total.checks + part.checks,
      mismatches: total.mismatches + part.mismatches,
    };
  }
  return total;
}

function countsOf(ratings: readonly RatingRecord[]): RatingCounts {
  return {
    rows: ratings.length,
    ratings: ratings.filter(({ value }) => value !== null).length,
    notes: ratings.filter(({ note }) => note !== "").length,
  };
}

function hasSameCounts(first: RatingCounts, second: RatingCounts): boolean {
  return (
    first.rows === second.rows && first.ratings === second.ratings && first.notes === second.notes
  );
}

function compareText(first: string, second: string): number {
  if (first === second) return 0;
  return first < second ? -1 : 1;
}

function sortByKey<T>(items: readonly T[], keyOf: (item: T) => string): T[] {
  return items.toSorted((first, second) => compareText(keyOf(first), keyOf(second)));
}

function comparableRecords(records: WorkbookRecords) {
  return {
    persons: sortByKey(records.persons, ({ bookId }) => bookId),
    periods: records.periods.toSorted((first, second) => first.code - second.code),
    reviews: sortByKey(records.reviews, ({ periodCode, personBookId }) =>
      JSON.stringify([periodCode, personBookId]),
    ),
    ratings: sortByKey(records.ratings, ({ periodCode, personBookId, skillId, side }) =>
      JSON.stringify([periodCode, personBookId, skillId, side]),
    ),
  };
}

export function verifyStoredBook(
  book: MatrixData,
  expected: WorkbookRecords,
  stored: WorkbookRecords,
): void {
  const evaluation = evaluationSummary(book, stored);
  const bookCounts = countsOf(expected.ratings);
  const databaseCounts = countsOf(stored.ratings);
  const hasSameRecords = isDeepStrictEqual(comparableRecords(expected), comparableRecords(stored));
  if (hasSameRecords && hasSameCounts(bookCounts, databaseCounts) && evaluation.mismatches === 0) {
    return;
  }
  throw new Error(
    `${VERIFY_FAILED}расхождений баллов: ${evaluation.mismatches} из ${evaluation.checks}; ` +
      `сотрудников в книге: ${expected.persons.length}, в базе: ${stored.persons.length}; ` +
      `периодов в книге: ${expected.periods.length}, в базе: ${stored.periods.length}; ` +
      `проверок в книге: ${expected.reviews.length}, в базе: ${stored.reviews.length}; ` +
      `строк оценок в книге: ${bookCounts.rows}, в базе: ${databaseCounts.rows}; ` +
      `оценок в книге: ${bookCounts.ratings}, в базе: ${databaseCounts.ratings}; ` +
      `примечаний в книге: ${bookCounts.notes}, в базе: ${databaseCounts.notes}.`,
  );
}
