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

## Optional backups

The backup option is disabled by default. Enabling it provisions a PVC mounted
at `/backups` in a scheduled, non-root PostgreSQL client job, not in the web
container. Supply a compatible client image by digest, a ConfigMap containing
the repository's `web/deploy/backup.sh` as `backup.sh`, and a separate existing
Secret with `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` and `PGPASSWORD`.
The job invokes the existing script's `once` command; the script owns dump
creation and retention. Verify a backup and restore on a disposable test
database before relying on it. The backup PVC is kept on Helm uninstall; manage its retention and eventual
deletion deliberately.
