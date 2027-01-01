# Deploying the matrix

This chart prepares one non-root application pod and an external PostgreSQL
database. It does not create a database or credentials. Build two images from
the same revision and root build context using `web/deploy/Dockerfile`: the
`app` and `migrate` targets. Publish them separately and supply their actual
references; the example test tags are not a claim of published images.
Production requires immutable digests for both.

Create an existing Secret named by `app.existingSecret` in the release namespace
with the `DATABASE_URL` key. An empty work database also needs
`FIRST_ADMIN_EMAIL` in that Secret. Optional SAML keys `SAML_ENTRY_POINT`,
`SAML_ISSUER` and `SAML_IDP_CERT` must be supplied together. Do not commit the
Secret, its values, or real data. Test uses training mode on a separate
synthetic database. Set `app.url` to the externally visible HTTPS address for
work mode, and set the actual number of trusted proxies. With ingress enabled,
set its matching host and existing TLS Secret.

The migrate image's own command first checks the database mode, then runs
Prisma migrations and prepares the installation. It runs as an init container;
the application cannot start if it fails. The single-replica Recreate strategy
avoids overlapping old and new instances during migration. Liveness
(`/api/live`) measures only the HTTP process; readiness (`/api/ready`) checks
the database. The ingress policy restricts traffic to the selected ingress
namespace; it is not an egress firewall.

From this directory, render and validate the test manifests without deploying:

```sh
helm lint . -f values-test.yaml
helm template matrix-test . -f values-test.yaml
```

Copy `values-prod.example.yaml` outside the repository and fill in both digests,
the HTTPS URL, Secret reference and optional ingress settings before rendering
the production manifest. An empty production digest is deliberately rejected.

## Environment contract

The application reads its settings from the environment only, and an empty
value counts as absent. In Kubernetes, the chart passes `app.*` values and the
Secret keys below into both containers; it always requires `DATABASE_URL` and
`app.url` (`APP_URL`) in both `test` and `prod`, and does not pass
`CATALOG_DATA_DIR` or `TRAINING_DATA_DIR`.

| Variable            | Local training | Helm test / prod | Default and rules                                                        |
| ------------------- | -------------- | ---------------- | ------------------------------------------------------------------------ |
| `APP_MODE`          | required       | required         | `training` or `work`; no default on purpose                              |
| `APP_URL`           | optional       | required         | local default `http://localhost:3514`; HTTPS except `localhost` in work  |
| `DATABASE_URL`      | optional       | required         | local absence uses `TRAINING_DATA_DIR`; chart requires the Secret key    |
| `TRUSTED_PROXIES`   | optional       | optional         | `0`; own proxies whose `X-Forwarded-For` is believed                     |
| `FIRST_ADMIN_EMAIL` | optional       | optional         | lowercased email; an empty work database also needs it                   |
| `SAML_ENTRY_POINT`  | optional       | optional         | the provider address people sign in through                              |
| `SAML_ISSUER`       | optional       | optional         | our name at the provider                                                 |
| `SAML_IDP_CERT`     | optional       | optional         | X.509 certificate as PEM or bare Base64                                  |
| `CATALOG_DATA_DIR`  | optional       | not passed       | local only; folder matching `data/` (chart uses the image's `/app/data`) |
| `TRAINING_DATA_DIR` | optional       | not passed       | local only; default `.artifacts/training-db` (embedded database folder)  |

The three SAML keys go together: only some of them stops the start, and a value
that does not parse as an X.509 certificate is a start error, not a sign-in
error. `APP_URL` must begin with `https`, except for `localhost`, in the work
mode and whenever SAML is set. The mode is also stored in the database
(`Installation.mode`), so a prepared `work` database refuses `APP_MODE=training`
and the other way round: the two modes never mix on one database.

## Production rollout and smoke checks

Build both images from one commit at the repository root and publish them
separately (`REV` names the revision being published; keep the trailing context
dot):

```sh
docker build -f web/deploy/Dockerfile --target migrate -t registry.example.com/matrix-migrate:REV .
docker build -f web/deploy/Dockerfile --target app -t registry.example.com/matrix-app:REV .
docker push registry.example.com/matrix-migrate:REV
docker push registry.example.com/matrix-app:REV
```

Write both published repositories and digests into the external file referenced
by `PROD_VALUES`: set `image.repository` and `migrateImage.repository` to the
published image paths, and set `image.digest` and `migrateImage.digest` to
`sha256:<64 hex>` **without** a leading `@` (the chart template joins
`repository` and `digest` with `@`). From the repository root, render and
deploy with the explicit chart path:

```sh
helm lint deploy/helm/competency-matrix -f "$PROD_VALUES"
helm template matrix-prod deploy/helm/competency-matrix -f "$PROD_VALUES"
helm upgrade --install matrix-prod deploy/helm/competency-matrix -f "$PROD_VALUES"
```

The `migrate` init container runs first and in order: `check-mode.ts` refuses a
prepared database of the other mode, Prisma applies the pending migrations, and
`prepare.ts` checks that the ordered sha256 checksums in `_prisma_migrations`
still match the image's own migration files before filling an empty work
database. A failed stage stops the application from starting.

Then smoke-check the live address:

```sh
curl -fsS -o /dev/null -w '%{http_code}\n' https://matrix.example.com/api/live
curl -fsS -o /dev/null -w '%{http_code}\n' https://matrix.example.com/api/ready
```

- `/api/live` answers `204` while the HTTP process is alive and never touches
  the database; the startup and liveness probes use it.
- `/api/ready` answers `204` only when the database responds and its
  `Installation.mode` equals `APP_MODE`, and `503` otherwise; the image health
  check and the readiness probe use it.
- Every page carries `X-Frame-Options: DENY`,
  `Content-Security-Policy: frame-ancestors 'none'`,
  `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin` (changed to `no-referrer`
  on `/sign-in/password`) and
  `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and
  `X-Powered-By` is never sent: `curl -fsSI https://matrix.example.com/` shows
  them.

## Backup, restore, and rollback

The backup option is disabled by default. Enabling it provisions a PVC mounted
at `/backups` in a scheduled, non-root PostgreSQL client job, not in the web
container. Supply a compatible client image by digest, a ConfigMap containing
the repository's `web/deploy/backup.sh` as `backup.sh`, and a separate existing
Secret with `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` and `PGPASSWORD`.
The job invokes the existing script's `once` command; the script owns dump
creation and retention. Verify a backup and restore on a disposable test
database before relying on it. The backup PVC is kept on Helm uninstall; manage
its retention and eventual deletion deliberately.

The same script works for the operator directly:

- `backup.sh once` writes `/backups/matrix-<UTC>.dump`: a custom-format dump
  made under `umask 077`, moved to its final name only when complete, with
  dumps older than 30 days removed.
- `backup.sh restore matrix-<UTC>.dump` restores into `${PGDATABASE}_restored`,
  compares the ordered sha256 fingerprint of `_prisma_migrations` against the
  live database and stops with `Incompatible database migration` unless the two
  agree; then it swaps the databases atomically and keeps the former one as
  `${PGDATABASE}_before_<UTC>`.

Rolling a release back (always take and verify a fresh `backup.sh once` dump
before any work upgrade):

`prepare.ts` (`isPrismaHistoryValid` in `web/server/store/embedded.ts`) requires
an exact match of migration count, order, names, and sha256 checksums in
`_prisma_migrations`, so an older image will not start against a database that
has already received an additional migration.

- Identical migration history (no migrations added or changed): restore the
  previous `image.digest` and `migrateImage.digest` (`sha256:<64 hex>`, without
  `@`) in `"$PROD_VALUES"` and apply them with
  `helm upgrade matrix-prod deploy/helm/competency-matrix -f "$PROD_VALUES"` (or
  run `helm rollback matrix-prod <revision>`), then repeat the `/api/live` and
  `/api/ready` smoke checks.
- Migration was applied (the `_prisma_migrations` history changed): stop the
  application first (`kubectl scale deployment matrix-prod --replicas=0`).
  Because `backup.sh restore` refuses a dump whose `_prisma_migrations`
  fingerprint differs from the live database, restore the pre-upgrade dump into
  a fresh database with `pg_restore --no-owner --exit-on-error` (keeping the
  migrated database under a backup name). Verify the restored database
  (`_prisma_migrations` and `Installation.mode`) before reopening writes, switch
  the database name or `DATABASE_URL` to it, set the compatible `image.digest`
  and `migrateImage.digest` in `"$PROD_VALUES"`, apply them with
  `helm upgrade matrix-prod deploy/helm/competency-matrix -f "$PROD_VALUES"`
  (which also restores `replicas: 1`), and repeat both smoke checks.
