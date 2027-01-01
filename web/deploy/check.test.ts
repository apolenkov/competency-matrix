import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const CHECKSUM_LINE = "    resolution: {integrity: sha512-";

function textOf(relative: string): string {
  return readFileSync(new URL(relative, import.meta.url), "utf8");
}

test("PostgreSQL suite includes the team move, snapshot and password link checks", () => {
  const manifest = readFileSync(new URL("../../package.json", import.meta.url), "utf8");
  assert.ok(manifest.includes("web/server/**/*.check.ts"));
  for (const file of ["admin/team-move", "store/snapshot", "auth/password-link"]) {
    assert.ok(readFileSync(new URL(`../server/${file}.check.ts`, import.meta.url), "utf8").length);
  }
});

interface NodePin {
  readonly digest: string;
  readonly version: string;
}

/**
The Dockerfile stages that start from a Node base; the migrate stage reuses the builder.
*/
function nodePins(dockerfile: string): NodePin[] {
  return dockerfile
    .matchAll(/^FROM node:([^\s-]+)-alpine@sha256:([0-9a-f]{64}) AS \S+$/gmu)
    .map(([, version = "", digest = ""]) => ({ digest, version }))
    .toArray();
}

function assertNodePins(dockerfile: string, nvmrc: string): void {
  const pins = nodePins(dockerfile);
  assert.equal(pins.length, 2, "the Dockerfile must build both stages from a pinned Node");
  const [first] = pins;
  assert.ok(first);
  for (const pin of pins) {
    assert.equal(pin.version, nvmrc, "the Dockerfile and .nvmrc must name the same Node");
    assert.equal(pin.digest, first.digest, "both Node bases must carry the same digest");
  }
}

function installedPnpm(dockerfile: string): string {
  const pattern = /^RUN npm install --global --no-audit --no-fund pnpm@(\S+)$/mu;
  const version = pattern.exec(dockerfile)?.[1];
  assert.ok(version, "the Dockerfile must install a pinned pnpm");
  return version;
}

function hasIntegrity(lock: string, entry: string): boolean {
  const lines = lock.split("\n");
  return lines.some(
    (line, at) => line === entry && lines[at + 1]?.startsWith(CHECKSUM_LINE) === true,
  );
}

function lockedManagerLines(specifier: string, version = specifier): string[] {
  return [
    "    packageManagerDependencies:",
    "      pnpm:",
    `        specifier: ${specifier}`,
    `        version: ${version}`,
  ];
}

function assertLockedManager(lock: string, version: string): void {
  const expected = lockedManagerLines(version).join("\n");
  const at = lock.indexOf(expected);
  const hasWholeLines =
    (at === 0 || lock[at - 1] === "\n") &&
    (at + expected.length === lock.length || lock[at + expected.length] === "\n");
  assert.ok(hasWholeLines, "the lock packageManagerDependencies must match pnpm");
}

function assertPnpmPins(dockerfile: string, manifest: string, lock: string): void {
  const declared = /"packageManager": "pnpm@([^"]+)"/u.exec(manifest)?.[1];
  const installed = installedPnpm(dockerfile);
  assert.equal(installed, declared, "the Dockerfile and packageManager must pin one pnpm");
  assertLockedManager(lock, installed);
  assert.ok(hasIntegrity(lock, `  pnpm@${installed}:`), "the lock must include pnpm integrity");
}

test("Dockerfile pins Node and pnpm to repository manifests", () => {
  const dockerfile = textOf("Dockerfile");
  assertNodePins(dockerfile, textOf("../../.nvmrc").trim());
  assertPnpmPins(dockerfile, textOf("../../package.json"), textOf("../../pnpm-lock.yaml"));
});

test("the lock must not match a pnpm version longer than the pinned one", () => {
  const specifier = "12.10.1";
  const lock = lockedManagerLines(specifier, "12.10.10").join("\n");
  assert.throws(() => {
    assertLockedManager(lock, specifier);
  }, /packageManagerDependencies/);
});
