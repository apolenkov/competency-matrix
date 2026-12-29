import assert from "node:assert/strict";
import type { SpawnSyncReturns } from "node:child_process";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { PrismaPGlite } from "pglite-prisma-adapter";

import { isPresent } from "../../../src/io/output.ts";
import { createMatrixWorkbook } from "../../../src/io/unified-workbook.ts";
import { RENAMED_SKILL } from "../../../src/io/web-records.fixtures.ts";
import { workbookToRecords } from "../../../src/io/web-records.ts";
import { runScript } from "../../../src/io/workbook.fixtures.ts";
import type { MatrixData } from "../../../src/logic/unified-model.ts";
import { PrismaClient } from "../../generated/client.ts";
import { inTransaction } from "../store/database.ts";
import { openEmbedded } from "../store/embedded.ts";
import { readRecords } from "../store/load-records.ts";
import { BOOK_SECRETS, bookMatrix, NOTE, withTemporary } from "./load-book.fixtures.ts";

const SCRIPT = path.join(import.meta.dirname, "load-book.ts");

async function withClient<T>(
  folder: string,
  run: (client: PrismaClient) => Promise<T>,
): Promise<T> {
  const embedded = await openEmbedded(folder);
  const client = new PrismaClient({ adapter: new PrismaPGlite(embedded) });
  try {
    return await run(client);
  } finally {
    await client.$disconnect();
    await embedded.close();
  }
}

async function writeBook(data: MatrixData, file: string): Promise<void> {
  await createMatrixWorkbook(data).xlsx.writeFile(file);
}

function runLoad(...parameters: string[]): SpawnSyncReturns<string> {
  return runScript(SCRIPT, parameters);
}

function assertNoBookData(result: SpawnSyncReturns<string>): void {
  const output = `${result.stdout}\n${result.stderr}`;
  for (const secret of BOOK_SECRETS) assert.ok(!output.includes(secret), secret);
  assert.doesNotMatch(output, /1[.,]5/u);
}

function expectedCounts(data: MatrixData): string {
  const records = workbookToRecords(data);
  const ratings = records.ratings.filter(({ value }) => value !== null).length;
  const notes = records.ratings.filter(({ note }) => note !== "").length;
  return (
    `сотрудников: ${records.persons.length}; периодов: ${records.periods.length}; ` +
    `проверок: ${records.reviews.length}; оценок: ${ratings}; примечаний: ${notes}`
  );
}

test("выдуманная книга загружается во внешнюю базу и печатает счётчики", async (t) => {
  await withTemporary(t, async (directory) => {
    const data = bookMatrix();
    const file = path.join(directory, "book.xlsx");
    await writeBook(data, file);
    const result = runLoad("--input", file, "--database", path.join(directory, "db"));
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, new RegExp(expectedCounts(data)));
    assertNoBookData(result);
  });
});

test("отчёт загрузки зовёт сверить самооценки со строками без метки", async (t) => {
  await withTemporary(t, async (directory) => {
    const data = bookMatrix();
    const row = data.assessments.find(
      ({ employeeId, skillId }) => employeeId === "E-101" && skillId === RENAMED_SKILL,
    );
    assert.ok(row);
    row.note = "Самооценка: пример\nсекретное продолжение";
    const file = path.join(directory, "book.xlsx");
    await writeBook(data, file);
    const result = runLoad("--input", file, "--database", path.join(directory, "db"));
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /самооценок со строками без метки: 1 \(позиция 2\)/u);
    assert.match(result.stdout, /проверьте до показа/u);
    assert.doesNotMatch(result.stdout, /продолжение|пример/u);
    assertNoBookData(result);
  });
});

test("повторный запуск без --replace отказывает, с --replace заменяет базу", async (t) => {
  await withTemporary(t, async (directory) => {
    const data = bookMatrix();
    const file = path.join(directory, "book.xlsx");
    await writeBook(data, file);
    const database = path.join(directory, "db");
    const first = runLoad("--input", file, "--database", database);
    assert.equal(first.status, 0, first.stderr);
    const second = runLoad("--input", file, "--database", database);
    assert.notEqual(second.status, 0);
    assert.match(second.stderr, /--replace/u);
    assertNoBookData(second);
    const replaced = runLoad("--input", file, "--database", database, "--replace");
    assert.equal(replaced.status, 0, replaced.stderr);
    assert.match(replaced.stdout, new RegExp(expectedCounts(data)));
    assertNoBookData(replaced);
  });
});

test("каталог базы с предком-репозиторием отклоняется", async (t) => {
  await withTemporary(t, async (directory) => {
    const repository = path.join(directory, "repo");
    await mkdir(repository);
    await writeFile(path.join(repository, ".git"), "gitdir: elsewhere");
    const database = path.join(repository, "nested", "db");
    const result = runLoad("--input", path.join(directory, "missing.xlsx"), "--database", database);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /вне репозитория/u);
    assert.equal(await isPresent(database), false);
  });
});

test("--replace отказывает чужому непустому каталогу и не пишет в него", async (t) => {
  await withTemporary(t, async (directory) => {
    const data = bookMatrix();
    const file = path.join(directory, "book.xlsx");
    await writeBook(data, file);
    const database = path.join(directory, "foreign");
    await mkdir(database);
    const foreign = path.join(database, "чужой.txt");
    await writeFile(foreign, "owner data");
    const result = runLoad("--input", file, "--database", database, "--replace");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /--replace/u);
    assert.deepEqual(await readdir(database), ["чужой.txt"]);
    assert.equal(await readFile(foreign, "utf8"), "owner data");
    assertNoBookData(result);
  });
});

test("--replace отказывает базе без миграций загрузчика", async (t) => {
  await withTemporary(t, async (directory) => {
    const data = bookMatrix();
    const file = path.join(directory, "book.xlsx");
    await writeBook(data, file);
    const database = path.join(directory, "empty-pglite");
    const embedded = await openEmbedded(database);
    await embedded.close();
    const result = runLoad("--input", file, "--database", database, "--replace");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /--replace/u);
    assertNoBookData(result);
  });
});

test("--replace отказывает базе с установкой, людьми без bookId и чужими строками", async (t) => {
  await withTemporary(t, async (directory) => {
    const data = bookMatrix();
    const file = path.join(directory, "book.xlsx");
    await writeBook(data, file);
    const database = path.join(directory, "db");
    const loaded = runLoad("--input", file, "--database", database);
    assert.equal(loaded.status, 0, loaded.stderr);
    const foreignPerson = await withClient(database, (client) =>
      client.person.create({ data: { name: "Чужой человек" } }),
    );
    const personRefusal = runLoad("--input", file, "--database", database, "--replace");
    assert.notEqual(personRefusal.status, 0);
    assert.match(personRefusal.stderr, /--replace/u);
    await withClient(database, (client) =>
      client.person.delete({ where: { id: foreignPerson.id } }),
    );
    await withClient(database, (client) =>
      client.samlRequest.create({ data: { id: "request-1", value: "value" } }),
    );
    const requestRefusal = runLoad("--input", file, "--database", database, "--replace");
    assert.notEqual(requestRefusal.status, 0);
    assert.match(requestRefusal.stderr, /--replace/u);
    await withClient(database, (client) => client.samlRequest.deleteMany());
    await withClient(database, (client) => client.installation.create({ data: { mode: "WORK" } }));
    const installationRefusal = runLoad("--input", file, "--database", database, "--replace");
    assert.notEqual(installationRefusal.status, 0);
    assert.match(installationRefusal.stderr, /--replace/u);
    const stored = await withClient(database, (client) => inTransaction(client, readRecords));
    assert.equal(stored.persons.length, data.employees.length);
    assert.ok(stored.ratings.some(({ note }) => note === NOTE));
    assertNoBookData(installationRefusal);
  });
});

test("--replace отказывает базе с командой или с отметкой о просмотре самооценки", async (t) => {
  await withTemporary(t, async (directory) => {
    const file = path.join(directory, "book.xlsx");
    await writeBook(bookMatrix(), file);
    const database = path.join(directory, "db");
    const loaded = runLoad("--input", file, "--database", database);
    assert.equal(loaded.status, 0, loaded.stderr);
    const assertRefused = (): void => {
      const result = runLoad("--input", file, "--database", database, "--replace");
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /--replace отклонён/u);
      assertNoBookData(result);
    };
    await withClient(database, (client) => client.team.create({ data: { name: "Ядро" } }));
    assertRefused();
    await withClient(database, async (client) => {
      await client.team.deleteMany();
      const { id: reviewId, personId: readerId } = await client.review.findFirstOrThrow();
      await client.selfRead.create({ data: { reviewId, readerId } });
    });
    assertRefused();
  });
});

test("--replace отказывает базе с отправкой и базе с черновиком", async (t) => {
  await withTemporary(t, async (directory) => {
    const file = path.join(directory, "book.xlsx");
    await writeBook(bookMatrix(), file);
    const row = { side: "SELF", skills: 1, at: new Date() } as const;
    const fill = {
      sending: (client: PrismaClient, of: { reviewId: string; authorId: string }) =>
        client.sending.create({ data: { ...of, ...row, kind: "SENT" } }),
      draft: (client: PrismaClient, of: { reviewId: string; authorId: string }) =>
        client.draftRun.create({ data: { ...of, side: row.side, changedAt: row.at } }),
    };
    for (const [name, write] of Object.entries(fill)) {
      const database = path.join(directory, name);
      const loaded = runLoad("--input", file, "--database", database);
      assert.equal(loaded.status, 0, loaded.stderr);
      await withClient(database, async (client) => {
        const { id: reviewId, personId: authorId } = await client.review.findFirstOrThrow();
        await write(client, { reviewId, authorId });
      });
      const result = runLoad("--input", file, "--database", database, "--replace");
      assert.notEqual(result.status, 0, name);
      assert.match(result.stderr, /--replace отклонён/u);
      assertNoBookData(result);
    }
  });
});

test("откат через CLI сохраняет старую базу при сбое записи с --replace", async (t) => {
  await withTemporary(t, async (directory) => {
    const data = bookMatrix();
    const firstFile = path.join(directory, "first.xlsx");
    await writeBook(data, firstFile);
    const database = path.join(directory, "db");
    const loaded = runLoad("--input", firstFile, "--database", database);
    assert.equal(loaded.status, 0, loaded.stderr);
    await withClient(database, (client) =>
      client.$executeRawUnsafe(
        `ALTER TABLE "Rating" ADD CONSTRAINT "test_refuse_note" ` +
          `CHECK ("note" <> 'отказ транзакции')`,
      ),
    );
    const second = bookMatrix();
    const row = second.assessments.find(
      ({ employeeId, skillId }) => employeeId === "E-101" && skillId === "skill-gamma",
    );
    assert.ok(row);
    row.note = "отказ транзакции";
    const secondFile = path.join(directory, "second.xlsx");
    await writeBook(second, secondFile);
    const result = runLoad("--input", secondFile, "--database", database, "--replace");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /изменения отменены/u);
    assert.doesNotMatch(result.stderr, /отказ транзакции/u);
    assertNoBookData(result);
    const stored = await withClient(database, (client) => inTransaction(client, readRecords));
    const expected = workbookToRecords(data);
    assert.equal(stored.periods.length, expected.periods.length);
    assert.equal(stored.reviews.length, expected.reviews.length);
    assert.equal(stored.ratings.length, expected.ratings.length);
    assert.deepEqual(
      stored.persons
        .map(({ bookId }) => bookId)
        .toSorted((first, second) => first.localeCompare(second)),
      expected.persons
        .map(({ bookId }) => bookId)
        .toSorted((first, second) => first.localeCompare(second)),
    );
    assert.ok(stored.ratings.some(({ note }) => note === NOTE));
    assert.ok(stored.ratings.every(({ note }) => note !== "отказ транзакции"));
  });
});

test("битая книга отклоняется и не создаёт базу", async (t) => {
  await withTemporary(t, async (directory) => {
    const file = path.join(directory, "broken.xlsx");
    await writeFile(file, "это не книга матрицы: секрет");
    const database = path.join(directory, "db");
    const result = runLoad("--input", file, "--database", database);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Книга не прочитана/u);
    assert.ok(!result.stderr.includes("это не книга"));
    assert.equal(await isPresent(database), false);
  });
});

test("вывод и ошибки не содержат имён, оценок, примечаний и ID людей", async (t) => {
  await withTemporary(t, async (directory) => {
    const data = bookMatrix();
    const file = path.join(directory, "book.xlsx");
    await writeBook(data, file);
    const database = path.join(directory, "db");
    const success = runLoad("--input", file, "--database", database);
    assert.equal(success.status, 0, success.stderr);
    assertNoBookData(success);
    const repeat = runLoad("--input", file, "--database", database);
    assert.notEqual(repeat.status, 0);
    assertNoBookData(repeat);
    const broken = path.join(directory, "broken.xlsx");
    await writeFile(broken, "мусор");
    const failure = runLoad("--input", broken, "--database", path.join(directory, "db2"));
    assert.notEqual(failure.status, 0);
    assertNoBookData(failure);
  });
});
