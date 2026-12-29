import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { type RatingRecord, workbookToRecords } from "../../../src/io/web-records.ts";
import type { MatrixData } from "../../../src/logic/unified-model.ts";
import { applyMigrations, hasOnlyKnownMigrations, openEmbedded } from "../store/embedded.ts";
import { BOOK_SECRETS, bookMatrix, withTemporary } from "./load-book.fixtures.ts";
import { verifyStoredBook } from "./load-check.ts";

function assertVerifyRefused(
  data: MatrixData,
  expected: ReturnType<typeof workbookToRecords>,
  stored: ReturnType<typeof workbookToRecords>,
): void {
  assert.throws(
    () => {
      verifyStoredBook(data, expected, stored);
    },
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /^Сверка базы с книгой не пройдена: /u);
      assert.match(error.message, /строк оценок в книге: \d+, в базе: \d+/u);
      assert.match(error.message, /оценок в книге: \d+, в базе: \d+/u);
      assert.match(error.message, /примечаний в книге: \d+, в базе: \d+/u);
      for (const secret of BOOK_SECRETS) assert.ok(!error.message.includes(secret), secret);
      return true;
    },
  );
}

test("расхождение прочитанной из базы книги с книгой отклоняется со счётчиком", () => {
  const data = bookMatrix();
  const records = workbookToRecords(data);
  const damaged = { ...records, ratings: records.ratings.slice(1) };
  assertVerifyRefused(data, records, damaged);
});

test("сверка замечает сторону и текст примечания при тех же счётчиках", () => {
  const data = bookMatrix();
  const records = workbookToRecords(data);
  const flipped: ReturnType<typeof workbookToRecords> = {
    ...records,
    ratings: records.ratings.map((rating, index) => {
      if (index !== 0) return rating;
      const side: RatingRecord["side"] = rating.side === "SELF" ? "LEAD" : "SELF";
      return { ...rating, side };
    }),
  };
  assertVerifyRefused(data, records, flipped);
  const changedNote = {
    ...records,
    ratings: records.ratings.map((rating) =>
      rating.note === "" ? rating : { ...rating, note: `${rating.note}!` },
    ),
  };
  assertVerifyRefused(data, records, changedNote);
});

type Records = ReturnType<typeof workbookToRecords>;

// Gives two skills the same averaged weights: role totals stay valid, and swapping their
// ratings keeps every score and count.
function twinSkillMatrix(): MatrixData {
  const data = bookMatrix();
  const [, first, second] = data.skills;
  assert.ok(first && second);
  const shared = first.weights.map((weight, role) => (weight + (second.weights[role] ?? 0)) / 2);
  first.weights = [...shared];
  second.weights = [...shared];
  return data;
}

function swapValues(data: MatrixData, records: Records): Records {
  const [, first, second] = data.skills;
  const matches = records.ratings.filter(
    ({ personBookId, side }) => personBookId === "E-101" && side === "SELF",
  );
  const one = matches.find(({ skillId }) => skillId === first?.id);
  const two = matches.find(({ skillId }) => skillId === second?.id);
  assert.ok(one && two);
  assert.notEqual(one.value, two.value);
  const ratings = records.ratings.map((rating) => {
    if (rating === one) return { ...rating, value: two.value };
    return rating === two ? { ...rating, value: one.value } : rating;
  });
  return { ...records, ratings };
}

function changeFirst<T>(items: readonly T[], change: (item: T) => T): T[] {
  return items.map((item, index) => (index === 0 ? change(item) : item));
}

function changePerson(records: Records, patch: Partial<Records["persons"][number]>): Records {
  return { ...records, persons: changeFirst(records.persons, (row) => ({ ...row, ...patch })) };
}

function changeReview(records: Records, patch: Partial<Records["reviews"][number]>): Records {
  return { ...records, reviews: changeFirst(records.reviews, (row) => ({ ...row, ...patch })) };
}

const SUBSTITUTIONS: ReadonlyMap<string, (data: MatrixData, records: Records) => Records> = new Map(
  [
    ["значения оценки", swapValues],
    ["роли сотрудника", (_, records) => changePerson(records, { role: "другая роль" })],
    ["роли в проверке", (_, records) => changeReview(records, { role: "другая роль" })],
    ["уровня сотрудника", (_, records) => changePerson(records, { assignedLevel: "другой" })],
    ["уровня в проверке", (_, records) => changeReview(records, { assignedLevel: "другой" })],
    ["имени", (_, records) => changePerson(records, { name: "Другое имя" })],
    [
      "каталога",
      (_, records) => ({
        ...records,
        periods: changeFirst(records.periods, ({ catalog, ...period }) => ({
          ...period,
          catalog: {
            ...catalog,
            skills: changeFirst(catalog.skills, (skill) => ({ ...skill, name: "Другой навык" })),
          },
        })),
      }),
    ],
  ],
);

test("сверка замечает подмену полей, не меняющую баллы и счётчики", async (t) => {
  const data = twinSkillMatrix();
  const records = workbookToRecords(data);
  verifyStoredBook(data, records, records);
  for (const [name, substitute] of SUBSTITUTIONS) {
    await t.test(`подмена ${name}`, () => {
      assert.throws(() => {
        verifyStoredBook(data, records, substitute(data, records));
      }, /расхождений баллов: 0 из/u);
    });
  }
});

async function writeMigration(folder: string, name: string, table: string): Promise<void> {
  await mkdir(path.join(folder, name), { recursive: true });
  await writeFile(path.join(folder, name, "migration.sql"), `CREATE TABLE "${table}" ("id" INT);`);
}

test("база с частью известных миграций принимается и получает недостающие", async (t) => {
  await withTemporary(t, async (directory) => {
    const older = path.join(directory, "older");
    const newer = path.join(directory, "newer");
    await writeMigration(older, "1_first", "first");
    await writeMigration(newer, "1_first", "first");
    await writeMigration(newer, "2_second", "second");
    const database = await openEmbedded();
    t.after(() => database.close());
    assert.equal(await hasOnlyKnownMigrations(database, newer), false);
    await applyMigrations(database, older);
    assert.equal(await hasOnlyKnownMigrations(database, newer), true);
    await applyMigrations(database, newer);
    await database.query('SELECT "id" FROM "second"');
    assert.equal(await hasOnlyKnownMigrations(database, newer), true);
    assert.equal(await hasOnlyKnownMigrations(database, older), false);
    await database.exec('DELETE FROM "embedded_migrations"');
    assert.equal(await hasOnlyKnownMigrations(database, newer), false);
  });
});
