// Needs a real PostgreSQL with the training people: the embedded one has a single connection and never races.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { journalEntries } from "../admin/journal.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { readSettings } from "../settings.ts";
import { connect } from "../store/database.ts";
import { ADMIN_LEAD, FILLING, person, reviewOf, TALKING } from "./blind.fixtures.ts";
import { ownSheetWithHistory } from "./sheet-journal.ts";
import { leadSheet } from "./sheets.ts";

const EMPLOYEE = "olga-klyucheva";
const ROUNDS = 25;
// An administrator who checks: the one side whose own sending can end its recall.
const LEAD = ADMIN_LEAD;

function sentCount(client: PrismaClient, reviewId: string): Promise<number> {
  return client.rating.count({ where: { reviewId, side: "LEAD", sentAt: { not: null } } });
}

async function raceOnce(client: PrismaClient, reviewId: string): Promise<"recall" | "answer"> {
  const lead = callerOf(client, LEAD);
  const { skills } = await leadSheet(client, LEAD, reviewId);
  const skillIds = skills.map(({ id }) => id);
  const main = skills.filter((skill) => skill.main).map(({ id }) => id);
  await client.rating.updateMany({ where: { reviewId, side: "LEAD" }, data: { sentAt: null } });
  await lead.save({ reviewId, ratings: skillIds.map((skillId) => ({ skillId, value: 2 })) });
  await lead.send({ reviewId, skillIds: main });
  const rest = skillIds.filter((id) => !main.includes(id));
  const answer = lead.send({ reviewId, skillIds: rest });
  const [recall] = await Promise.allSettled([lead.recall({ reviewId }), answer]);
  const isRecalled = recall.status === "fulfilled";
  // Once every skill is sent nothing is taken back, and after a recall the rest cannot be sent alone.
  assert.equal(await sentCount(client, reviewId), isRecalled ? 0 : skillIds.length);
  return isRecalled ? "recall" : "answer";
}

test("taking the sending back and sending the last skills never both win", async (t) => {
  const client = await connect(readSettings());
  t.after(() => client.$disconnect());
  const review = await client.review.findFirst({
    where: { personId: EMPLOYEE, period: { closedAt: null } },
    select: { id: true },
  });
  const reviewId = required(review?.id);
  const winners = new Set<string>();
  for (let round = 0; round < ROUNDS; round += 1) {
    winners.add(await raceOnce(client, reviewId));
  }
  t.diagnostic(`won: ${[...winners].join(", ")}`);
});

test("only one of two simultaneous edits wins and the other can be reapplied", async (t) => {
  const client = await connect(readSettings());
  t.after(() => client.$disconnect());
  const viewer = person(FILLING);
  const api = callerOf(client, viewer);
  const read = async () => required(await ownSheetWithHistory(client, viewer));
  for (let round = 0; round < ROUNDS; round += 1) {
    const { sheet, expected } = await read();
    const { reviewId } = sheet;
    await client.draftRun.deleteMany({ where: { reviewId } });
    const edits = sheet.skills
      .slice(0, 2)
      .map(({ id, value }) => ({ skillId: id, value: value === 1 ? 2 : 1 }));
    const write = (version: string, rating: (typeof edits)[number]) =>
      api.saveOwn({
        reviewId,
        expected: version,
        requestId: crypto.randomUUID(),
        ratings: [rating],
      });
    const attempts = await Promise.allSettled(edits.map((edit) => write(expected, edit)));
    const conflicts = attempts.filter((result) => result.status === "rejected");
    assert.equal(conflicts.length, 1);
    const rejected = required(conflicts[0]);
    assert.match(String(rejected.reason), /другом окне/u);
    const latest = await read();
    await write(latest.expected, required(edits[attempts.indexOf(rejected)]));
    const after = await read();
    for (const { skillId, value } of edits) {
      assert.equal(after.sheet.skills.find(({ id }) => id === skillId)?.value, value);
    }
    const runs = await client.draftRun.findMany({ where: { reviewId } });
    assert.deepEqual(
      runs.map(({ skillIds }) => new Set(skillIds)),
      [new Set(edits.map(({ skillId }) => skillId))],
    );
  }
});

test("whoever becomes the tech lead while the journal is read learns of no later recall", async (t) => {
  const client = await connect(readSettings());
  t.after(() => client.$disconnect());
  const reviewId = await reviewOf(client, TALKING);
  const { reviewerId } = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  const { id } = await client.person.create({ data: { name: "Второй админ", isAdmin: true } });
  const reader = person(id, { isAdmin: true });
  const recalls = async (): Promise<number> => {
    const filter = { personId: TALKING, action: "Самооценка отозвана" };
    const found = await journalEntries(client, reader, filter);
    return found.length;
  };
  const assign = (to: string | null) =>
    client.review.update({ where: { id: reviewId }, data: { reviewerId: to } });
  t.after(() => assign(reviewerId));
  const recall = {
    reviewId,
    authorId: TALKING,
    side: "SELF",
    kind: "RECALLED",
    skills: 1,
  } as const;
  for (let round = 0; round < ROUNDS; round += 1) {
    await assign(reviewerId);
    const before = await recalls();
    const change = async (): Promise<void> => {
      await assign(id);
      await client.sending.create({ data: { ...recall, at: new Date() } });
    };
    const [seen] = await Promise.all([recalls(), change()]);
    assert.ok(seen <= before, "the recall came after the reader had become the tech lead");
    assert.equal(await recalls(), 0);
  }
});
