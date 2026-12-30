# Changelog

## Unreleased

### Added

- `.nvmrc` pinning Node.js `26.15.1` (matching `web/deploy/Dockerfile` and `package.json`
  `engines`).
- `AGENTS.md`, `REVIEW.md`, and `CHANGELOG.md` documenting test locations (`src/` and `web/`),
  mandatory browser screen verification (`pnpm test:web` / `pnpm check:full`), and release history.
- HTTP security headers in `web/next.config.ts` (`X-Frame-Options: DENY`,
  `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, preserving
  `Referrer-Policy: no-referrer` on `/sign-in/password`) with automated tests.
- Outgoing Git tree verification before and after `pre-push` checks and redacted Gitleaks 8.30.1
  scanning for staged and outgoing commits, merge diffs, commit messages, and annotated tags.
- Test-count gate wired into both `pnpm test` and `pnpm test:web` so missing, skipped, todo, or
  flaky tests fail the run.

### Changed

- Expanded `SECURITY.md` to describe the web application deployment model, authentication, session
  protections, browser headers, personal data handling, and backup precautions.
- Updated `CONTRIBUTING.md`, `.github/pull_request_template.md`, `README.md`, and `README.ru.md`
  with the pinned Node.js version, Gitleaks 8.30.1 requirement, and mandatory pre-handover screen
  checks (`pnpm check:full`).

## 1.0.0

Initial public release of the competency matrix with a fictional library sample catalog.

### Added

- Web assessment application (`web/`) with self-assessment, blind lead review, revision history,
  undo/restore, administrator directories, and isolated training mode.
- Work-mode authentication supporting password login with rate limiting, single-use password-setup
  links, optional SAML 2.0 SSO, and database backup/restore tooling (`web/deploy/backup.sh`).
- Offline Excel workbook and employee-form generators (`src/`).
- Shared code standard verification, strict TypeScript/ESLint/Prettier/cspell/ls-lint/layer/knip
  checks, unit/integration tests across `src/` and `web/`, and Playwright E2E scenarios.
