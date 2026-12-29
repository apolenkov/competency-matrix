import { z } from "zod";

import { loadCatalog } from "../../../src/io/catalog.ts";
import { readData, ROLES } from "../../../src/io/catalog-files.ts";
import { type PeriodCatalog, productRows } from "./catalog.ts";

/**
The products an empty database starts with; after that the administrator keeps them.
*/
export const FIRST_PRODUCTS = Object.entries(
  z.record(z.string(), z.string()).parse(readData("products.json")),
).map(([id, name]) => ({ id, name }));

/**
The catalogue of data/ as it is now; a period keeps its own copy.
*/
export function roleCatalog(): PeriodCatalog {
  const { skills, thresholds } = loadCatalog();
  return { roles: ROLES, thresholds, skills: skills.map((skill) => ({ ...skill })) };
}

/**
The first questionnaire of an empty database.
*/
export function currentCatalog(): PeriodCatalog {
  const catalog = roleCatalog();
  return { ...catalog, skills: [...catalog.skills, ...productRows(catalog, FIRST_PRODUCTS)] };
}
