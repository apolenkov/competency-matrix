# Contributing

Start with [the README](README.md). Use Node.js 26.15.1 (pinned in `.nvmrc`), pnpm 12.10.1 and
Gitleaks 8.30.1. Install the locked dependencies; the installation also installs the Git hooks.

```sh
pnpm install --frozen-lockfile
pnpm check
```

Before handing over or merging a change, run both `pnpm check` and the browser screen scenarios
(`pnpm test:web`, or `pnpm check:full` to run both together) against the isolated training database
(`.artifacts/e2e-db`). Install Chromium once with `pnpm exec playwright install chromium`. Both
`pnpm test` (covering `src/**/*.test.ts` and `web/**/*.test.ts`) and `pnpm test:web` enforce a
minimum executed test count with zero failed, skipped, todo, or flaky tests.

For documentation-only changes, `pnpm format` and `pnpm ls-lint` check the text and file names;
note clearly in the pull request if browser scenarios were skipped. Keep the normal Git hooks
enabled (`--no-verify` is forbidden): `pre-push` verifies that the outgoing commit matches the
checked working tree before and after checks and runs redacted Gitleaks scans on outgoing commits,
messages, and tags.

Use one focused change per pull request. Describe the problem, how to reproduce it, the change,
and the exact checks you ran; state which checks did not run. See [review rules](REVIEW.md).

Only use fictional examples. Do not commit real competency assessments, catalogues, database
exports, personal screenshots, or credentials. Follow the [security policy](SECURITY.md) for
suspected vulnerabilities.
