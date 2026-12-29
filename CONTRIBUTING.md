# Contributing

Start with [the README](README.md). Use Node.js 26, pnpm 12.10.1 and Gitleaks.
Install the locked dependencies; the installation also installs the Git hooks.

```sh
pnpm install --frozen-lockfile
pnpm check
```

For browser changes, install Chromium with `pnpm exec playwright install chromium` and run
`pnpm check:full` against the isolated training database. For documentation-only changes,
`pnpm format` and `pnpm ls-lint` check the text and file names. Keep the normal Git hooks enabled.

Use one focused change per pull request. Describe the problem, how to reproduce it, the change,
and the exact checks you ran; state which checks did not run.

Only use fictional examples. Do not commit real competency assessments, catalogues, database
exports, personal screenshots, or credentials. Follow the [security policy](SECURITY.md) for
suspected vulnerabilities.
