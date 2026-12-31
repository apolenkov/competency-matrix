# Working in this repository

Follow [Contributing](CONTRIBUTING.md) for setup and checks. Keep changes focused on the requested behavior.

- For workbook changes, trace the command in `src/entry/` to the relevant logic or file operation.
- For browser changes, cover the affected user action in `web/e2e/` and run `pnpm check:full`.
- Use fictional examples and fresh output paths. Leave generated files in `web/generated/` untouched.
- Update [English](README.md) and [Russian](README.ru.md) instructions together.

Report what changed, which checks passed or failed, and what remains unverified.
