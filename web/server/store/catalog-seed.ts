import { z } from "zod";

/**
The first filling of the roles, skills and reference books from data/: after it the database is the source.
*/
import { catalogIndex, readData } from "../../../src/io/catalog-files.ts";
import { LEVEL_NAMES, TOTAL_WEIGHT } from "../../../src/logic/unified-model.ts";
import type { PrismaClient } from "../../generated/client.ts";
import type { PeriodCatalog } from "./catalog.ts";
import { FIRST_PRODUCTS, roleCatalog } from "./current-catalog.ts";
import { inTransaction, type Store } from "./database.ts";

const SCALE = ["не знаю", "с помощью", "без помощи", "сложные задачи"];
/**
A weight up to these asks for the mark 1 and 2, a heavier one for 3.
*/
const LIGHT_WEIGHT = 8;
const MIDDLE_WEIGHT = 20;
const NEED_HIGH = 3;
function hintsOf(path: string): Readonly<Record<string, string>> {
  return z.record(z.string(), z.string()).parse(readData(path));
}

/**
The hint files lie beside the skill files of the catalogue, under the same names.
*/
function skillHints(): Readonly<Record<string, string>> {
  const { skills } = catalogIndex;
  const files = skills.map((path) => hintsOf(`skill-hints/${path.slice("skills/".length)}`));
  return Object.fromEntries(files.flatMap((hints) => Object.entries(hints)));
}

/**
The required mark any other skill starts with, from its weight in the role.
*/
function needOf(weight: number): number {
  if (weight <= 0) return 0;
  if (weight < LIGHT_WEIGHT) return 1;
  return weight < MIDDLE_WEIGHT ? 2 : NEED_HIGH;
}

async function addStages(
  store: Store,
  { skills }: PeriodCatalog,
): Promise<ReadonlyMap<string, string>> {
  const existing = await store.stage.findMany();
  const stages = new Map(existing.map(({ name, id }) => [name, id]));
  const hints = hintsOf("skill-hints/topics.json");
  const blocks = new Set(skills.map(({ block }) => block));
  for (const [position, name] of [...blocks].entries()) {
    const data = { name, about: hints[name] ?? "", position };
    const prior = stages.get(name);
    if (prior === undefined) {
      const { id } = await store.stage.create({ data, select: { id: true } });
      stages.set(name, id);
    } else {
      await store.stage.update({ where: { id: prior }, data: { position } });
    }
  }
  return stages;
}

async function addSkills(store: Store, catalog: PeriodCatalog): Promise<void> {
  const stages = await addStages(store, catalog);
  const hints = skillHints();
  const data = catalog.skills.map(({ id, name, block, sourceBlock, sourceName }, position) => ({
    id,
    name,
    sourceBlock,
    sourceName,
    position,
    about: hints[id] ?? "",
    stageId: stages.get(block) ?? "",
  }));
  await store.skill.createMany({ data });
}

async function addRoles(store: Store, { roles, skills }: PeriodCatalog): Promise<void> {
  for (const [position, name] of roles.entries()) {
    const role = await store.role.create({ data: { name, position } });
    const data = skills.map(({ id: skillId, weights }) => {
      const weight = weights[position] ?? 0;
      return { roleId: role.id, skillId, weight, need: needOf(weight) };
    });
    await store.roleSkill.createMany({ data });
    await store.roleSkillWeight.createMany({ data: data.filter(({ need }) => need > 0) });
  }
}

async function addScales(store: Store, { thresholds }: PeriodCatalog): Promise<void> {
  const levels = thresholds.map((share, index) => ({
    name: LEVEL_NAMES[index] ?? "",
    fromPoints: Math.round(share * TOTAL_WEIGHT),
  }));
  await store.level.createMany({ data: levels });
  await store.scaleStep.createMany({ data: SCALE.map((name, value) => ({ value, name })) });
}

async function addProducts(store: Store, isInitialized: boolean): Promise<void> {
  if ((await store.product.count()) > 0) return;
  // A dictionary that has already served a period can be empty by choice.
  if (isInitialized && (await store.period.count()) > 0) return;
  await store.product.createMany({
    data: FIRST_PRODUCTS.map((row, position) => ({ ...row, position })),
  });
}

export async function lockCatalog(store: Store): Promise<void> {
  await store.$executeRaw`LOCK TABLE "Role" IN SHARE ROW EXCLUSIVE MODE`;
  const isInitialized = (await store.role.count()) > 0;
  await addProducts(store, isInitialized);
  if (isInitialized) return;
  const catalog = roleCatalog();
  await addSkills(store, catalog);
  await addRoles(store, catalog);
  await addScales(store, catalog);
}

// Seed once if a workbook supplied the period before a catalog was created.
export async function refreshCatalog(client: PrismaClient): Promise<void> {
  if ((await client.period.count()) > 0) await inTransaction(client, lockCatalog);
}
