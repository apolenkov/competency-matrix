// The points of every role come from the whole catalogue, and a role without weights breaks no screen.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { RatingsView } from "../../contract/admin.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { ADMIN, reviewOf, TALKING, training } from "../review/blind.fixtures.ts";
import type { PeriodCatalog } from "../store/catalog.ts";

const HIGHEST = 3;
const EMPTY_ROLE = "Новая роль";

type Session = Awaited<ReturnType<typeof training>>;

async function openCatalog(client: Session): Promise<{ id: string; catalog: PeriodCatalog }> {
  const { id, catalog } = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  return { id, catalog: catalog as unknown as PeriodCatalog };
}

/**
Both sides have answered the whole catalogue with the highest mark, not the skills of one role only.
*/
async function rateEverything(client: Session, reviewId: string): Promise<PeriodCatalog> {
  const { catalog } = await openCatalog(client);
  await client.rating.deleteMany({ where: { reviewId } });
  await client.rating.createMany({
    data: catalog.skills.flatMap(({ id: skillId }) =>
      (["SELF", "LEAD"] as const).map((side) => ({
        reviewId,
        skillId,
        side,
        value: HIGHEST,
        sentAt: new Date(),
      })),
    ),
  });
  return catalog;
}

async function listRow(client: Session) {
  const { people } = await adminSheet(client, ADMIN, "read");
  return required(people.find(({ personId }) => personId === TALKING));
}

test("every role counts its own skills, not those of the role of the review", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  const catalog = await rateEverything(client, reviewId);
  // The first look at the roles fills the book, as the card does before it offers the choice.
  await callerOf(client, ADMIN).roles();
  const { role } = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  const place = catalog.roles.indexOf(role);
  const other = catalog.roles.findIndex((name) => name !== role);
  const view: RatingsView = await ratingsView(client, ADMIN, reviewId);
  assert.ok(view.roleScores.every(({ points, level }) => points === 1000 && level !== null));
  assert.equal("missing" in view, false);
  assert.equal("pickedRole" in view, false);
  const roleOf = (scores: typeof view.roleScores, roleName: string): number =>
    required(scores.find(({ roleName: name }) => name === roleName)).points;
  const row = await listRow(client);
  assert.deepEqual([row.roleName, row.points], [view.roleName, roleOf(view.roleScores, role)]);
  assert.notEqual(row.level, null);

  // A difference in a skill that only the other role holds moves that role's points; the review's role
  // and the list, which both see the role's own skills only, stay untouched.
  const foreign = required(
    catalog.skills.find(({ weights }) => weights[place] === 0 && (weights[other] ?? 0) > 0),
  );
  const key = { reviewId, skillId: foreign.id, side: "SELF" } as const;
  await client.rating.update({ where: { reviewId_skillId_side: key }, data: { value: 0 } });
  const after = await ratingsView(client, ADMIN, reviewId);
  const { differences } = await listRow(client);
  assert.equal(roleOf(after.roleScores, role), 1000, "the role of the review keeps its points");
  assert.ok(roleOf(after.roleScores, required(catalog.roles[other])) < 1000);
  assert.equal(differences, 0);
});

test("a role nobody has filled yet has no points and closes no screen", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  const { id, catalog } = await openCatalog(client);
  const opened = await ratingsView(client, ADMIN, reviewId);
  const before = opened.roleScores;
  await client.period.update({
    where: { id },
    data: {
      catalog: {
        ...catalog,
        roles: [...catalog.roles, EMPTY_ROLE],
        skills: catalog.skills.map((skill) => ({ ...skill, weights: [...skill.weights, 0] })),
      },
    },
  });
  const { roleScores, roleName } = await ratingsView(client, ADMIN, reviewId);
  assert.equal(roleScores.length, before.length + 1, "one more role has appeared");
  assert.ok(
    before.every((old) => roleScores.some((now) => now.roleName === old.roleName)),
    "the roles that were there keep their lines",
  );
  const empty = required(roleScores.find(({ roleName: name }) => name === EMPTY_ROLE));
  assert.deepEqual([empty.points, empty.level], [0, null], "a role without weights counts nothing");
  assert.ok(empty.levelReason !== null, "and says why in the words of the calculation");
  const { people } = await adminSheet(client, ADMIN, "read");
  assert.ok(people.length > 0);
  assert.ok(roleName !== EMPTY_ROLE, "the review keeps the role it was opened with");
  await client.review.update({ where: { id: reviewId }, data: { role: EMPTY_ROLE } });
  const named = await ratingsView(client, ADMIN, reviewId);
  assert.equal(named.roleName, EMPTY_ROLE);
  assert.equal(named.roleScores.find((score) => score.roleName === EMPTY_ROLE)?.level, null);
});

test("a role made by the administrator is counted in the next period", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const [first] = await api.roles();
  await api.createRole({ name: EMPTY_ROLE, baseId: required(first).id });
  const { id } = await openCatalog(client);
  await api.closePeriod({ periodId: id });
  await api.openPeriod();
  await rateEverything(client, await reviewOf(client, TALKING));
  const { roleScores } = await ratingsView(client, ADMIN, await reviewOf(client, TALKING));
  const made = required(roleScores.find(({ roleName }) => roleName === EMPTY_ROLE));
  assert.deepEqual([made.points, made.level === null], [1000, false]);
});

test("the reasons of a role follow the marks that count and add up to its points", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  const { roleScores } = await ratingsView(client, ADMIN, reviewId);
  for (const { roleName, points, reasons } of roleScores) {
    const gained = reasons.reduce((total, topic) => total + topic.gained, 0);
    assert.equal(gained, points * 10, roleName);
  }
  const catalog = await rateEverything(client, reviewId);
  // An optional skill leaves the self-rating of the review complete.
  const { role } = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  const own = catalog.roles.indexOf(role);
  const heaviest = required(
    catalog.skills
      .filter(({ weights }) => weights[own] === 0 && (weights[0] ?? 0) > 0)
      .toSorted((a, b) => (b.weights[0] ?? 0) - (a.weights[0] ?? 0))[0],
  );
  // A mark that is not sent yet counts nowhere: the screen says that there is no answer.
  await client.rating.updateMany({
    where: { reviewId, skillId: heaviest.id },
    data: { sentAt: null },
  });
  const after = await ratingsView(client, ADMIN, reviewId);
  const reason = required(
    after.roleScores[0]?.reasons
      .flatMap(({ skills }) => skills)
      .find(({ id }) => id === heaviest.id),
  );
  assert.deepEqual(
    [reason.mark, reason.gained, reason.possible],
    [null, 0, required(heaviest.weights[0]) * 10],
  );
});

test("percentages and minimums wait for the lead to send the main answers", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  const catalog = await rateEverything(client, reviewId);
  const scores = () => ratingsView(client, ADMIN, reviewId);
  const full = await scores();
  assert.ok(full.roleScores.every((score) => score.percentage === 100 && score.meetsMinimum));
  const where = { reviewId, side: "LEAD" } as const;
  await client.rating.updateMany({ where, data: { value: 1 } });
  const low = await scores();
  assert.ok(low.roleScores.length > 0);
  for (const { roleName, percentage, meetsMinimum, reasons } of low.roleScores) {
    const gained = reasons.reduce((total, topic) => total + topic.gained, 0);
    assert.deepEqual([percentage, gained, meetsMinimum], [33.33, 3333, false], roleName);
  }
  const { id } = await openCatalog(client);
  const roleMinimums = catalog.roles.map((_, index) => (index === 0 ? 33 : 34));
  await client.period.update({ where: { id }, data: { catalog: { ...catalog, roleMinimums } } });
  const compared = await scores();
  assert.equal(compared.roleScores[0]?.meetsMinimum, true);
  assert.equal(compared.roleScores[1]?.meetsMinimum, false);
  await client.rating.updateMany({ where, data: { sentAt: null } });
  const draft = await scores();
  assert.deepEqual(draft.roleScores, []);
  await client.rating.updateMany({ where: { reviewId }, data: { sentAt: null } });
  const silent = await scores();
  assert.deepEqual(silent.roleScores, []);
});

test("a skill nobody has answered keeps the role from its minimum, main or not", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  const catalog = await rateEverything(client, reviewId);
  const { id } = await openCatalog(client);
  const skills = catalog.skills.map((skill) => {
    if (skill.id !== "demo-01" && skill.id !== "demo-03") return skill;
    const weights = [...skill.weights];
    weights[0] = skill.id === "demo-03" ? 50 : 450;
    return { ...skill, weights };
  });
  await client.period.update({
    where: { id },
    data: { catalog: { ...catalog, skills } },
  });
  const lightest = required(
    skills
      .filter(({ weights }) => (weights[0] ?? 0) > 0)
      .toSorted((a, b) => (a.weights[0] ?? 0) - (b.weights[0] ?? 0))[0],
  );
  await client.rating.deleteMany({ where: { reviewId, skillId: lightest.id } });
  const { roleScores } = await ratingsView(client, ADMIN, reviewId);
  const { percentage, meetsMinimum, level } = required(roleScores[0]);
  assert.ok(percentage !== null && percentage > 90 && percentage < 100);
  // The level stands by the answers there are; the open minimum tells the screen to say «not all».
  assert.deepEqual([meetsMinimum, level], [null, "Senior+"]);
});

test("a role with zeros everywhere is rated in full and says why it has no level", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  await rateEverything(client, reviewId);
  await client.rating.updateMany({ where: { reviewId }, data: { value: 0 } });
  const { roleScores } = await ratingsView(client, ADMIN, reviewId);
  for (const { percentage, meetsMinimum, level, levelReason } of roleScores) {
    assert.deepEqual(
      [percentage, meetsMinimum, level, levelReason],
      [0, false, null, "Нет знаний по роли"],
    );
  }
});
