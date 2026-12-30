# Review rules

Review changes against the current `main` branch. Mark pre-existing issues clearly when they were
already present on the base commit.

An independent reviewer checks the requirements, diff, and verification evidence. List each remark
with severity (`blocker`, `major`, `minor`, or `nit`), exact `file:line`, impact, and proof marked
as "run" or "reasoning", ending with a clear verdict.

## Project checks

From the repository root run `pnpm install --frozen-lockfile`.

- Unit and integration tests cover both `src/**/*.test.ts` and `web/**/*.test.ts` (`pnpm test`,
  enforcing a minimum executed test count with zero skips or todo items).
- Before handover and before merge, verify `pnpm check` and `pnpm test:web` (`pnpm check:full`) so
  static gates, unit/integration tests, and browser screen scenarios all pass against the isolated
  training database (`.artifacts/e2e-db`). For documentation-only changes, state clearly if browser
  scenarios were skipped and why.
- When changing PostgreSQL locking, transactions, migrations, or backup scripts, also verify
  `pnpm test:postgres` (`web/server/**/*.check.ts`).
- Pushing a branch runs `lefthook.yml` `pre-push`: outgoing Git tree verification before and after
  checks, redacted Gitleaks 8.30.1 secret scanning over outgoing commits, messages, and tags, and
  all `pnpm check` steps. Never bypass hooks with `--no-verify`.
