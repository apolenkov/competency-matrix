# Agent rules

- Layout: `src/` holds the calculation model and offline Excel workbook/form tools; `web/` holds
  the Next.js web application, Prisma schema, server logic, UI, and browser scenarios; `data/`
  holds the fictional library sample catalog; `openspec/` holds specifications; `standards/` is a
  hash-pinned copy of the shared code standard and must never be edited.
- Runtime: pin Node.js to `.nvmrc` (`26.15.1`), use `pnpm` 12.10.1 and Gitleaks 8.30.1.
- Tests live in both `src/` and `web/`:
  - Unit and integration tests: `src/**/*.test.ts` and `web/**/*.test.ts` (run via `pnpm test`).
  - Browser screen scenarios: `web/e2e/*.spec.ts` (run via `pnpm test:web`).
  - Real PostgreSQL concurrency and snapshot checks: `web/server/**/*.check.ts` (run via
    `pnpm test:postgres`).
- Mandatory checks before handover:
  1. `pnpm check` — runs `standards:verify`, `typecheck`, `lint`, `format`, `spell`, `ls-lint`,
     `layers`, `unused`, `copies`, and `pnpm test`.
  2. `pnpm test:web` (or `pnpm check:full`, which runs both `pnpm check` and `pnpm test:web`) —
     builds the web application and verifies browser screens against the isolated training database
     in `.artifacts/e2e-db`. Both `pnpm test` and `pnpm test:web` enforce minimum executed test
     counts with zero failed, skipped, todo, or flaky tests.
  3. `pnpm test:postgres` — required when changing PostgreSQL locking, transactions, migrations, or
     backup/restore logic.
- Pre-commit and pre-push hooks: keep normal Git hooks enabled and never use `--no-verify`.
  Pre-push checks that each outgoing non-deletion ref resolves to checked-out `HEAD` and that the
  default Git context, index, and tracked bytes match before and after all checks, and runs
  redacted Gitleaks 8.30.1 scans over outgoing commits, merge diffs, commit messages, and annotated
  tags.
- Do not silence checks with inline comments or weaken rules in `standards.local.json`.
- Public repository hygiene: use fictional data only; never commit real assessments, catalogs,
  personal records, database dumps, private addresses, or credentials.
