## Change

What problem does this address? Link the relevant issue if there is one.

## Verification

List the commands run, their outcomes, and any checks not run (and why):

- [ ] `pnpm check` (static checks + unit/integration tests across `src/` and `web/`)
- [ ] `pnpm test:web` / `pnpm check:full` (browser screen scenarios against `.artifacts/e2e-db`)
- [ ] `pnpm test:postgres` (required when changing PostgreSQL locking, transactions, or migrations)

## Public content

Use fictional examples only. Do not include personal assessments, credentials, real database
exports, or internal material. Follow the [security policy](https://github.com/apolenkov/competency-matrix/blob/main/SECURITY.md)
for suspected vulnerabilities.
