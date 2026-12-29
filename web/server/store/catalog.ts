import { z } from "zod";

import { catalogIndex as index } from "../../../src/io/catalog-files.ts";

const supplement = new Set(index.supplement);

export const roleRenames = z.array(
  z.object({ id: z.string(), original: z.string(), current: z.string() }),
);
// A role minimum is a percent of the role's own maximum: nothing, and one whole role, are its ends.
const MAX_PERCENT = 100;

const skillSchema = z.object({
  id: z.string(),
  block: z.string(),
  name: z.string(),
  sourceBlock: z.string(),
  sourceName: z.string(),
  weights: z.array(z.number()),
});

/**
Skills, weights and thresholds as they were when the period was opened.
*/
const catalogSchema = z.object({
  roles: z.array(z.string()),
  thresholds: z.array(z.number()),
  levelIds: z.array(z.string()).optional(),
  levelNames: z.array(z.string()).optional(),
  /**
  The minimum match of every role, in percent of its own maximum; a snapshot written before the
  field holds none and every role then asks the default of src/logic/review/role-match.ts.
  */
  roleMinimums: z.array(z.int().min(0).max(MAX_PERCENT)).optional(),
  skills: z.array(skillSchema),
});

export type PeriodCatalog = z.infer<typeof catalogSchema>;

export function readCatalog(value: unknown): PeriodCatalog {
  return catalogSchema.parse(value);
}

export function roleIndex({ roles }: PeriodCatalog, role: string): number {
  const index = roles.indexOf(role);
  if (index === -1) throw new Error(`The period has no role "${role}"`);
  return index;
}

const PRODUCT = "product";

/**
The rows of the products in a snapshot. This is the only mark of a product: its id may be any.
*/
export function productRows(
  { roles }: Pick<PeriodCatalog, "roles">,
  products: readonly { readonly id: string; readonly name: string }[],
): PeriodCatalog["skills"] {
  return products.map(({ id, name }) => ({
    id,
    name,
    block: "Продукты",
    sourceBlock: PRODUCT,
    sourceName: name,
    weights: roles.map(() => 0),
  }));
}

export function isProduct({ sourceBlock }: { readonly sourceBlock: string }): boolean {
  return sourceBlock === PRODUCT;
}

/**
Use the weights frozen at period start, even if an administrator edits the catalogue later.
*/
export function sheetSkills({ skills }: PeriodCatalog): PeriodCatalog["skills"] {
  return skills.filter(
    (skill) =>
      supplement.has(skill.id) || isProduct(skill) || skill.weights.some((weight) => weight > 0),
  );
}
