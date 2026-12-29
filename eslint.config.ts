import { defineConfig } from "eslint/config";
import prettierConfig from "eslint-config-prettier";
import reactHooks from "eslint-plugin-react-hooks";
import unicorn from "eslint-plugin-unicorn";

import { standardEslintConfig } from "./standards/eslint.ts";
import { layoutConfig } from "./standards/layout.ts";

// The hash-pinned copies in standards/ follow only the shared rules they were released with.
const REPO_FILES = [
  "{src,web}/**/*.{ts,tsx}",
  "eslint.config.ts",
  "knip.ts",
  ".dependency-cruiser.ts",
];

// Next.js, Prisma and Playwright take a page or their settings from the default export.
const DEFAULT_EXPORT_FILES = [
  "eslint.config.ts",
  "knip.ts",
  ".dependency-cruiser.ts",
  "web/{next,prisma,playwright}.config.ts",
  "web/app/**/{page,layout,loading,not-found}.tsx",
];

export default defineConfig(
  ...layoutConfig({ rootDir: import.meta.dirname }),
  // Installed packages and local output: the books and forms built by hand and by tests.
  { ignores: ["node_modules/**", ".artifacts/**", "exports/**", ".worktrees/**"] },
  // The build and the database client are generated.
  { ignores: ["web/.next/**", "web/generated/**", "web/next-env.d.ts"] },
  // unicorn/recommended turns off core rules it replaces, so it goes before the shared standard,
  // which then turns them back on.
  { files: REPO_FILES, ...unicorn.configs.recommended },
  // Before the shared standard: it turns off no-unexpected-multiline, which the standard keeps on.
  prettierConfig,
  ...standardEslintConfig({ rootDir: import.meta.dirname, configFiles: DEFAULT_EXPORT_FILES }),
  { files: ["web/{app,ui}/**/*.{ts,tsx}"], ...reactHooks.configs.flat.recommended },
  {
    files: REPO_FILES,
    rules: {
      // The book and the form keep empty values as null, and ExcelJS returns null.
      "unicorn/no-null": "off",
    },
  },
);
