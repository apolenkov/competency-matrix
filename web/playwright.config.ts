import { defineConfig } from "@playwright/test";

const PORT = process.env.E2E_PORT ?? "3515";
/**
MATRIX_URL checks an application that already runs, for example in a container.
*/
const RUNNING = process.env.MATRIX_URL;
const ADDRESS = RUNNING ?? `http://localhost:${PORT}`;
const START_LIMIT_MS = 120_000;
const TEST_LIMIT_MS = 60_000;

const SERVER = {
  command: `node web/server/setup/prepare.ts && node --import ./web/server/training/slow-database.ts node_modules/next/dist/bin/next start web --hostname localhost --port ${PORT}`,
  cwd: "..",
  url: `${ADDRESS}/sign-in`,
  timeout: START_LIMIT_MS,
  env: {
    APP_MODE: "training",
    APP_URL: ADDRESS,
    TRAINING_DATA_DIR: ".artifacts/e2e-db",
    // The checks name the addresses of people themselves, as the proxy of a server does.
    TRUSTED_PROXIES: "1",
  },
};

/**
A built application on a fresh training database: `pnpm test:web` clears the folder before the start.
*/
export default defineConfig({
  testDir: "e2e",
  // The provider test requires a configured training account.
  // The work mode starts the build of this folder, which an application that runs elsewhere does not have.
  testIgnore: [
    ...(process.env.TRAINING_PASSWORD === undefined ? ["saml.spec.ts"] : []),
    ...(RUNNING === undefined ? [] : ["work-mode.spec.ts"]),
  ],
  outputDir: "../.artifacts/e2e",
  timeout: TEST_LIMIT_MS,
  // The scenarios share one database, and the team scenarios move the very people that
  // the rating scenarios check: one worker keeps the shared base from racing itself.
  workers: 1,
  reporter: "list",
  use: { baseURL: ADDRESS, viewport: { width: 1360, height: 900 }, reducedMotion: "reduce" },
  ...(RUNNING === undefined
    ? { webServer: SERVER }
    : {
        projects: [
          { name: "first-load", testMatch: /first-load\.setup\.ts$/u },
          { name: "screens", dependencies: ["first-load"] },
        ],
      }),
});
