import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { TestContext } from "node:test";

import { matrixFixture } from "../../../src/io/web-records.fixtures.ts";
import type { MatrixData } from "../../../src/logic/unified-model.ts";

export const NOTE = "секретное примечание";
export const BOOK_SECRETS = [
  "Иванова Анна",
  "Петров Борис",
  "Сидорова Вера",
  "Иванов Сергей",
  "E-101",
  "E-102",
  "E-103",
  "E-104",
  "E-105",
  NOTE,
];

export function bookMatrix(): MatrixData {
  const data = matrixFixture();
  const row = data.assessments.find(
    ({ employeeId, skillId }) => employeeId === "E-101" && skillId === "skill-gamma",
  );
  assert.ok(row);
  row.note = NOTE;
  return data;
}

export async function withTemporary(
  t: TestContext,
  run: (directory: string) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(path.join(tmpdir(), "load-book-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await run(directory);
}
