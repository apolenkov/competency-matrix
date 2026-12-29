import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { applyMigrations, hasOnlyKnownMigrations, openEmbedded } from "./embedded.ts";

const folder = new URL("../../prisma/migrations/", import.meta.url);

test("the baseline applies once, enforces live keys and detects a changed receipt", async (t) => {
  const database = await openEmbedded();
  t.after(() => database.close());
  await applyMigrations(database, folder.pathname);
  await database.exec(`INSERT INTO "Period" (id,code,catalog) VALUES ('one', 202601, '{}')`);
  await applyMigrations(database, folder.pathname);
  const sql = await readFile(new URL("0001_init/migration.sql", folder));
  const checksum = createHash("sha256").update(sql).digest("hex");
  const { rows } = await database.query("SELECT * FROM embedded_migrations");
  assert.deepEqual(rows, [{ name: "0001_init", checksum }]);
  await assert.rejects(
    database.exec(`INSERT INTO "Period" (id,code,catalog) VALUES ('two', 202602, '{}')`),
    /Period_one_open/u,
  );
  await database.exec(`INSERT INTO "Role" (id,name,position) VALUES ('one','Reader',0)`);
  await assert.rejects(
    database.exec(`INSERT INTO "Role" (id,name,position) VALUES ('two','Reader',1)`),
    /Role_name_live/u,
  );
  await database.exec(
    `UPDATE "Role" SET "deletedAt"=now(); INSERT INTO "Role" (id,name,position) VALUES ('two','Reader',1)`,
  );
  await assert.rejects(
    database.exec(
      `INSERT INTO "PeriodCheckpoint" (id,"periodId","actorId",snapshot) VALUES ('c','one','unknown','{}')`,
    ),
    /PeriodCheckpoint_actorId_/u,
  );
  await database.exec(`INSERT INTO "Level" (id,name,"fromPoints") VALUES ('low','Low',0)`);
  await assert.rejects(
    database.exec(`INSERT INTO "Level" (id,name,"fromPoints") VALUES ('other','Other',0)`),
    /Level_points_live/u,
  );
  await database.exec(`UPDATE "SelfRevision" SET kind='edit' WHERE false`);
  await database.exec("UPDATE embedded_migrations SET checksum = 'changed'");
  assert.equal(await hasOnlyKnownMigrations(database, folder.pathname), false);
  await assert.rejects(applyMigrations(database, folder.pathname), /history mismatch/u);
});
