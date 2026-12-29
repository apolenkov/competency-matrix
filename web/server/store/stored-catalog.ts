/**
The catalogue of the database as a new period takes it: live roles, skills and products, weights scaled to 1000.
*/
import { TOTAL_WEIGHT } from "../../../src/logic/unified-model.ts";
import { type PeriodCatalog, productRows } from "./catalog.ts";
import { lockCatalog } from "./catalog-seed.ts";
import type { Store } from "./database.ts";
import { product } from "./products.ts";

/**
Whole numbers that keep the shares and add up to exactly 1000; all zeros stay zeros.
*/
function scaled(weights: readonly number[]): number[] {
  const sum = weights.reduce((total, weight) => total + weight, 0);
  if (sum === 0) return [...weights];
  const exact = weights.map((weight) => (weight * TOTAL_WEIGHT) / sum);
  const result = exact.map((weight) => Math.floor(weight));
  const left = TOTAL_WEIGHT - result.reduce((total, weight) => total + weight, 0);
  const byRest = exact
    .map((weight, index) => ({ index, rest: weight - Math.floor(weight) }))
    .toSorted((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of byRest.slice(0, left)) result[index] = (result[index] ?? 0) + 1;
  return result;
}

async function liveSkills(
  store: Store,
): Promise<Omit<PeriodCatalog["skills"][number], "weights">[]> {
  const rows = await store.skill.findMany({
    where: { deletedAt: null },
    orderBy: [{ stage: { position: "asc" } }, { position: "asc" }],
    include: { stage: { select: { name: true } } },
  });
  return rows.map(({ id, name, sourceBlock, sourceName, stage }) => ({
    id,
    name,
    block: stage.name,
    sourceBlock,
    sourceName,
  }));
}

async function roleWeights(
  store: Store,
  roleId: string,
  skillIds: readonly string[],
): Promise<number[]> {
  const rows = await store.roleSkill.findMany({ where: { roleId } });
  const weights = new Map(rows.map(({ skillId, weight }) => [skillId, weight]));
  return scaled(skillIds.map((id) => weights.get(id) ?? 0));
}

export async function storedCatalog(store: Store): Promise<PeriodCatalog> {
  await lockCatalog(store);
  const skills = await liveSkills(store);
  const roles = await store.role.findMany({
    where: { deletedAt: null },
    orderBy: { position: "asc" },
  });
  const columns: number[][] = [];
  const skillIds = skills.map(({ id }) => id);
  for (const { id } of roles) columns.push(await roleWeights(store, id, skillIds));
  const levels = await store.level.findMany({
    where: { deletedAt: null },
    orderBy: { fromPoints: "asc" },
  });
  const names = roles.map(({ name }) => name);
  const products = productRows({ roles: names }, await product.rows(store));
  const weighed = skills.map((skill, row) => ({
    ...skill,
    weights: columns.map((column) => column[row] ?? 0),
  }));
  return {
    roleMinimums: roles.map(({ minimum }) => minimum),
    roles: names,
    thresholds: levels.map(({ fromPoints }) => fromPoints / TOTAL_WEIGHT),
    levelIds: levels.map(({ id }) => id),
    levelNames: levels.map(({ name }) => name),
    // Only period snapshots contain products. Role editors cannot assign them a weight.
    skills: [...weighed, ...products],
  };
}
