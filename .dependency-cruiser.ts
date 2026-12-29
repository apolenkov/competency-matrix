// Rules of module dependencies for dependency-cruiser: the shared rules and the layers of src.
import type { IConfiguration } from "dependency-cruiser";

import { standardLayerRules } from "./standards/layout.ts";

const config: IConfiguration = {
  forbidden: [
    // Shared rules: no cycles at run time, no tests in working code, lib lowest.
    ...standardLayerRules,
    {
      name: "model-without-excel-files-and-cli",
      severity: "error",
      comment: "The calculation imports no workbook code, no command line and no file access.",
      from: { path: "^src/(data|logic)/" },
      to: { path: "^src/(io|entry)/" },
    },
    {
      name: "model-without-packages",
      severity: "error",
      comment: "The calculation needs neither Excel nor any other package or Node module.",
      from: { path: "^src/(data|logic)/", pathNot: String.raw`\.test\.ts$` },
      to: {
        dependencyTypes: ["core", "npm", "npm-dev", "npm-optional", "npm-peer"],
      },
    },
    {
      name: "io-without-commands",
      severity: "error",
      comment: "Reading and writing books does not depend on the command line.",
      from: { path: "^src/io/" },
      to: { path: "^src/entry/" },
    },
    {
      name: "books-without-web",
      severity: "error",
      comment: "The books and the calculation work without the web assessment.",
      from: { path: "^src/" },
      to: { path: "^web/" },
    },
    {
      name: "database-only-on-the-server",
      severity: "error",
      comment: "Only the server reads the database: there the rules decide who may see a rating.",
      from: { path: "^web/", pathNot: "^web/(server|generated)/" },
      to: { path: "^web/generated/|/(@prisma|pg|@electric-sql|pglite-prisma-adapter)/" },
    },
    {
      name: "screens-without-server-code",
      severity: "error",
      comment:
        "A screen knows the server only by the type of its API, so nothing hidden gets into the page code.",
      from: { path: "^web/ui/" },
      to: { path: "^web/(server|app)/", dependencyTypesNot: ["type-only"] },
    },
    {
      name: "server-without-screens",
      severity: "error",
      comment: "The rules and the data do not depend on pages and screens.",
      from: { path: "^web/server/" },
      to: { path: "^web/(app|ui)/" },
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    doNotFollow: { path: "node_modules" },
    exclude: { path: String.raw`^web/(\.next|generated/internal)/` },
  },
};

export default config;
