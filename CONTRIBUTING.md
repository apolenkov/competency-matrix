# Contributing

Use Node.js 26.15.1 ([.nvmrc](.nvmrc)), pnpm 12.10.1 and Gitleaks 8.30.1.
Run `pnpm install --frozen-lockfile` from the project root. This installs the Git hooks
and generates the Prisma client. Keep the hooks enabled and use Conventional Commits.

## Checks

- For documentation alone, run `pnpm format` and `pnpm ls-lint`.
- For code, run `pnpm check`. It includes `pnpm test`, which runs the Node.js tests in both `src/` and `web/`.
- For browser changes, install Chromium with `pnpm exec playwright install chromium` and run
  `pnpm check:full`. This runs `pnpm check` followed by `pnpm test:web` (Playwright).

Leave `MATRIX_URL` unset for local browser tests. The suite resets `.artifacts/e2e-db`
and starts a training server. Use fictional data only.

## Pull requests

Keep each change focused. Include steps to reproduce the problem, the expected result
and the checks you ran. See the [review checklist](REVIEW.md).

Keep real assessments, catalogs, database exports, personal screenshots and credentials
out of the repository. Report suspected vulnerabilities through the [security policy](SECURITY.md).
