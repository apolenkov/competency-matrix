# Security policy

## Scope and deployment model

This repository contains two components:

- Offline Excel workbook and employee-form tools in `src/`.
- A Next.js web assessment application in `web/` backed by PostgreSQL (`APP_MODE=work`) or an
  isolated local PGlite database (`APP_MODE=training`).

Work deployments require `DATABASE_URL` and an `https://` `APP_URL` (only `localhost` may use
`http://`). `TRUSTED_PROXIES` defaults to `0`, so forwarded client-address headers are ignored
unless explicitly configured for reverse proxies you control.

## Authentication, sessions, and browser protections

- Work sign-in supports password login with per-account and per-address rate limiting, single-use
  expiring password-setup links (`/sign-in/password`, delivered via URL fragment with
  `Referrer-Policy: no-referrer`), and optional SAML 2.0 SSO.
- Session tokens are stored hashed in the database and delivered in `HttpOnly`, `SameSite=Lax`
  cookies (`Secure` in work/HTTPS mode). Removing a person revokes administrator rights, active
  sessions, and open password links.
- Role permissions and blind-review visibility are enforced server-side.
- HTTP responses disable `X-Powered-By` and send `X-Frame-Options: DENY`,
  `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin` (`no-referrer` on `/sign-in/password`), and
  `Permissions-Policy: camera=(), microphone=(), geolocation=()`.

## Personal data and database backups

In real deployments, the database, Excel exports, audit logs, and PostgreSQL dumps produced by
`web/deploy/backup.sh` (written with `umask 077` into `/backups`) contain personal data and skill
assessments. Keep backups and exports encrypted and access-controlled outside the repository, and
never attach them to issues, pull requests, or logs.

## Reporting a vulnerability

Do not describe a suspected vulnerability in a public issue, pull request, or discussion.

If the repository's **Security** tab offers **Report a vulnerability**, use that private form.
Otherwise, open an issue titled "Private security contact requested" with no vulnerability details
and wait for a private reporting channel.

In the private report, include the affected version or commit, the impact, and reproducible steps
with fictional data. Never attach real skill assessments, personal records, database exports,
credentials, or tokens.

Use an isolated local training instance for verification, not a live system.
