import { execFileSync } from "node:child_process";
import path from "node:path";

import type { NextConfig } from "next";

import { NEW_PASSWORD_PAGE } from "./contract/sign-in.ts";

/**
Which code the pages are built from and when; an image built without Git names the time alone.
*/
function buildMark(): string {
  const format = { timeZone: "Europe/Moscow", dateStyle: "short", timeStyle: "short" } as const;
  const at = new Date().toLocaleString("ru-RU", format);
  try {
    const head = ["rev-parse", "--short=7", "HEAD"];
    const options = { cwd: import.meta.dirname, encoding: "utf8" } as const;
    return `${execFileSync("git", head, options).trim()} · ${at}`;
  } catch {
    return at;
  }
}

const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const config: NextConfig = {
  // Written into the pages at the build, so a running application names its own build.
  env: { BUILD_MARK: buildMark() },
  // The image takes only the files the server needs; `next start` works without it.
  ...(process.env.NEXT_STANDALONE === "true" && { output: "standalone" }),
  // The calculation in src/ is one level above; both live in one repository.
  turbopack: { root: path.join(import.meta.dirname, "..") },
  outputFileTracingRoot: path.join(import.meta.dirname, ".."),
  // PGlite loads its WebAssembly files next to its own code, so it must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite", "pglite-prisma-adapter"],
  poweredByHeader: false,
  // Every response blocks framing and MIME sniffing; the password-link page drops the referrer altogether.
  headers: () => [
    { source: "/:path*", headers: SECURITY_HEADERS },
    {
      source: NEW_PASSWORD_PAGE,
      headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
    },
  ],
  // A team had a page of its own; its old address leads to the list that holds everything it did.
  redirects: () =>
    Promise.resolve([
      { source: "/admin/teams/:id", destination: "/admin/teams", permanent: false },
    ]),
  // The rules for agents live in the root AGENTS.md; Next.js must not write its own file.
  agentRules: false,
  // The block of upgrade reminders in that file has a switch of its own.
  experimental: { agentUpgrade: false },
  // The badge of the development server covers the buttons on a phone.
  devIndicators: false,
};

export default config;
