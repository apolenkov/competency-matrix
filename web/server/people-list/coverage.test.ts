import assert from "node:assert/strict";
import test from "node:test";

import { ROLES } from "../../../src/io/catalog-files.ts";
import { required } from "../../../src/logic/required.ts";
import { mainSkills } from "../../../src/logic/review/main-skills.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { ADMIN, LEAD, reviewOf, TALKING, training } from "../review/blind.fixtures.ts";
import { readCatalog, roleIndex } from "../store/catalog.ts";
import { createPerson, peopleList } from "./people-list.ts";

const FRONT = "maria-snegova";
const WAIT = "ждёт оценки лида";
const PARTIAL = "Не все навыки оценены";
type Client = Awaited<ReturnType<typeof training>>;

async function front(client: Client, canRate: boolean, personId: string = FRONT) {
  const reviewId = await reviewOf(client, personId);
  const { role, period } = await client.review.findUniqueOrThrow({
    where: { id: reviewId },
    include: { period: true },
  });
  const catalog = readCatalog(period.catalog);
  const skills = mainSkills(catalog.skills, roleIndex(catalog, role));
  const sentAt = new Date();
  await client.rating.deleteMany({ where: { reviewId } });
  await client.rating.createMany({
    data: catalog.skills.map(({ id: skillId }) => ({
      reviewId,
      skillId,
      side: "SELF" as const,
      authorId: personId,
      value: 3,
      sentAt,
    })),
  });
  await client.rating.createMany({
    data: (canRate ? skills : catalog.skills).map(({ id: skillId }) => ({
      reviewId,
      skillId,
      side: "LEAD" as const,
      authorId: LEAD.personId,
      value: canRate ? 1 : null,
      cannotRate: !canRate,
      note: canRate ? "" : "Нет примеров",
      sentAt,
    })),
  });
  return role;
}

async function rowFor(
  client: Client,
  mode: "summary" | "roles" = "roles",
  personId: string = FRONT,
) {
  const { rows } = await peopleList(client, ADMIN, mode);
  return required(rows.find((row) => row.personId === personId));
}

test("a level of Library from the self ratings always says that not everything is rated", async (t) => {
  const client = await training(t);
  const name = await front(client, true);
  const { roles, assessed } = await rowFor(client);
  const library = required(roles.find((role) => role.name === "Каталогизатор"));
  assert.ok(library.level !== null && library.points !== null);
  assert.deepEqual([library.reason, library.missing, library.skills], [PARTIAL, null, []]);
  assert.equal(roles[0]?.name, name);
  assert.ok(roles[0].level);
  assert.equal(assessed, true);
});

test("no role of a person the lead has finished waits for the lead", async (t) => {
  const client = await training(t);
  await front(client, true);
  const { roles, assessed } = await rowFor(client);
  assert.ok(roles.some((role) => role.reason === null));
  const without = roles.filter((role) => role.reason !== null);
  assert.ok(without.length > 0);
  assert.ok(without.every((role) => role.reason === PARTIAL));
  assert.ok(roles.every((role) => role.reason !== WAIT));
  // The status of the row, which the head counts, follows the same rule in both views.
  const { rows } = await peopleList(client, ADMIN, "summary");
  assert.equal(assessed, true);
  assert.equal(required(rows.find((row) => row.personId === FRONT)).assessed, true);
});

type Levels = readonly (readonly [string, string | null])[];
function leveled(entries: Levels): Levels {
  return entries
    .filter(([, level]) => level !== null)
    .toSorted(([a], [b]) => a.localeCompare(b, "ru"));
}

test("the comparison names the same levels as the list of people", async (t) => {
  const client = await training(t);
  await front(client, true);
  const reviewId = await reviewOf(client, FRONT);
  // Compare all roles above the minimum, including the one with only two skills.
  await client.rating.updateMany({ where: { reviewId, side: "LEAD" }, data: { value: 2 } });
  const compared = async () => {
    const { roleScores } = await ratingsView(client, ADMIN, reviewId);
    return roleScores.map((score) => [score.roleName, score.level] as const);
  };
  const open = leveled(await compared());
  const { roles } = await rowFor(client);
  assert.deepEqual(open, leveled(roles.map((role) => [role.name, role.level] as const)));
  // A closed period stays as the calculation names it, the self-rating included.
  await client.period.updateMany({ where: { closedAt: null }, data: { closedAt: new Date() } });
  const closed = leveled(await compared());
  assert.deepEqual(closed, open);
});

test("without a review to show nobody is awaited and no role is named", async (t) => {
  const client = await training(t);
  // A person added under an open period has a role for the next one and no review in this one.
  const { personId } = await createPerson(client, ADMIN, { name: "Новый Человек" });
  await client.person.update({ where: { id: personId }, data: { manualRole: "Библиотекарь" } });
  const listed = await peopleList(client, ADMIN);
  const added = listed.rows.find((row) => row.personId === personId);
  const { roles, assessed, reviewId } = required(added);
  assert.deepEqual([roles, assessed, reviewId], [[], null, null]);
  await client.period.updateMany({ where: { closedAt: null }, data: { closedAt: new Date() } });
  // The others keep the closed review; whoever was not in it still has none.
  const closed = await peopleList(client, ADMIN);
  const outside = required(closed.rows.find((row) => row.personId === personId));
  assert.deepEqual([outside.roles, outside.assessed, outside.reviewId], [[], null, null]);
  assert.ok(closed.rows.some((person) => person.roles.length > 0));
});

test("cannot rate on every skill gives a preliminary score and counts as sent", async (t) => {
  const client = await training(t);
  await front(client, false, TALKING);
  const { roles, assessed, isLeadSent } = await rowFor(client, "roles", TALKING);
  assert.deepEqual(new Set(roles.map(({ name }) => name)), new Set(ROLES));
  assert.ok(roles.every((role) => role.points === 1000));
  const { people } = await adminSheet(client, ADMIN, "read");
  const row = required(people.find((item) => item.personId === TALKING));
  assert.equal(row.stage, "talking");
  assert.equal(row.pendingReason, "ждёт разговора");
  const own = required(roles.find((role) => role.name === row.roleName));
  assert.equal(roles[0]?.name, row.roleName);
  assert.deepEqual(
    roles.slice(1).map(({ name }) => name),
    ROLES.filter((name) => name !== row.roleName),
  );
  assert.deepEqual([own.level, own.points], [row.level, row.points]);
  assert.equal(own.reason, "предварительно");
  assert.equal(row.isPreliminary, true);
  assert.ok(roles.every((role) => role.missing === null && role.nextLevel === null));
  assert.deepEqual([assessed, isLeadSent], [true, true]);
  const summary = await rowFor(client, "summary", TALKING);
  assert.equal(summary.assessed, true);
});

test("only a sent numeric administrator override replaces the lead for coverage", async (t) => {
  const client = await training(t);
  const name = await front(client, true);
  const reviewId = await reviewOf(client, FRONT);
  const { skillId } = await client.rating.findFirstOrThrow({ where: { reviewId, side: "LEAD" } });
  const where = { reviewId_skillId_side: { reviewId, skillId, side: "ADMIN" as const } };
  await client.rating.create({
    data: {
      ...where.reviewId_skillId_side,
      authorId: ADMIN.personId,
      cannotRate: true,
      note: "Нет примеров",
    },
  });
  async function check(isRated: boolean) {
    const { roles, assessed } = await rowFor(client);
    const role = required(roles.find((entry) => entry.name === name));
    assert.equal(role.reason === null, isRated);
    const { roleScores } = await ratingsView(client, ADMIN, reviewId);
    const compared = required(roleScores.find((score) => score.roleName === name));
    assert.notEqual(compared.percentage, null);
    assert.equal(compared.meetsMinimum !== null, isRated);
    assert.equal(assessed, true);
    assert.deepEqual([role.points, role.level], [compared.points, compared.level]);
    const summary = await rowFor(client, "summary");
    assert.equal(summary.assessed, true);
  }
  await check(true);
  await client.rating.update({ where, data: { sentAt: new Date() } });
  await check(false);
  await client.rating.update({ where, data: { value: 2, cannotRate: false } });
  await check(true);
});

test("without a tech lead the sent self-rating gives the points and nobody is awaited", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  await client.rating.deleteMany({ where: { reviewId, side: "LEAD" } });
  const waiting = await rowFor(client, "roles", TALKING);
  assert.equal(waiting.assessed, false);
  assert.equal(waiting.roles[0]?.reason, WAIT);
  await client.review.update({ where: { id: reviewId }, data: { reviewerId: null } });
  const alone = await rowFor(client, "roles", TALKING);
  assert.equal(alone.assessed, true);
  assert.equal(typeof alone.roles[0]?.points, "number");
});
