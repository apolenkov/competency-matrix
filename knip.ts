// Unused files, exports and dependencies: what Knip must not report, each with a reason.
import type { KnipConfig } from "knip";

const config: KnipConfig = {
  // The check of an open book in Microsoft Excel is started by hand.
  // Next.js finds pages and routes by the name of the file; the scripts of web are started by package.json.
  entry: [
    "src/entry/*.ts",
    "src/entry/push/*.ts",
    "web/app/**/{page,layout,loading,not-found,route}.{ts,tsx}",
    "web/server/setup/*.ts",
    // Loaded via --import by web/playwright.config.ts webServer.command.
    "web/server/training/slow-database.ts",
    "web/server/**/*.check.ts",
    "web/e2e/*.spec.ts",
    "web/e2e/first-load.setup.ts",
    "web/{next,prisma,playwright}.config.ts",
  ],
  // The copy of the shared standard is pinned by its hash; the source repository uses all its exports.
  ignoreIssues: { "standards/**": ["exports"] },
};

export default config;
