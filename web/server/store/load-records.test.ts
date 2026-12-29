import assert from "node:assert/strict";
import test from "node:test";

import { PrismaPGlite } from "pglite-prisma-adapter";

import { notedMatrixFixture } from "../../../src/io/web-records.fixtures.ts";
import { workbookToRecords } from "../../../src/io/web-records.ts";
import { withDirectory } from "../../../src/io/workbook.fixtures.ts";
import { PrismaClient } from "../../generated/client.ts";
import { inTransaction } from "./database.ts";
import { applyMigrations, openEmbedded } from "./embedded.ts";
import { writeRecords } from "./load-records.ts";

const MIGRATIONS = new URL("../../prisma/migrations/", import.meta.url).pathname;

test("оценка лида из книги не записана рукой оцениваемого, самооценка — его", async () => {
  await withDirectory("load-records-authors", async (directory) => {
    const records = workbookToRecords(await notedMatrixFixture(directory));
    assert.ok(records.ratings.some(({ side }) => side === "LEAD"));
    const embedded = await openEmbedded();
    await applyMigrations(embedded, MIGRATIONS);
    const client = new PrismaClient({ adapter: new PrismaPGlite(embedded) });
    try {
      const rows = await inTransaction(client, async (store) => {
        await writeRecords(store, records, false);
        return store.rating.findMany({
          select: { side: true, authorId: true, review: { select: { personId: true } } },
        });
      });
      assert.equal(rows.length, records.ratings.length);
      for (const row of rows) {
        assert.equal(row.authorId === row.review.personId, row.side === "SELF");
      }
      assert.ok(rows.every(({ side, authorId }) => side === "SELF" || authorId === null));
      assert.ok(rows.some(({ side, authorId }) => side === "SELF" && authorId !== null));
    } finally {
      await client.$disconnect();
      await embedded.close();
    }
  });
});
