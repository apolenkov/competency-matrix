# Competency matrix

[Русский](README.ru.md)

Rate a skill, compare your rating with a team lead’s and restore a previous assessment without losing its history.

```text
Sample catalog ─┬─ Browser → self-assessment → review → history
                └─ Commands → Excel workbook → individual forms
```

## Run locally

Clone with Git. Install Node.js 26.15.1 and pnpm 12.10.1. Git hooks for contributors also require Gitleaks 8.30.1. From the project root run

```sh
pnpm install --frozen-lockfile
pnpm web
```

Open [the demo](http://localhost:3514). Under **Учебный вход**, choose a fictional user and select **Войти**. The interface is in Russian. The first run seeds an empty local database.

Use an empty database. To use your own catalog, set `CATALOG_DATA_DIR` to an absolute path outside the project with the same layout as `data/`. Existing installations keep their catalog.

## Deploying on Kubernetes

See the [Helm chart and deployment instructions](deploy/helm/competency-matrix/README.md) for external PostgreSQL, separate migration and application images, and the readiness checks.

## Excel without a server

```sh
pnpm build:matrix --output exports/matrix.xlsx
pnpm build:forms --input exports/matrix.xlsx --output exports/forms
```

Choose unused output paths. Existing workbooks and form folders are protected.

In the library example, ratings of 3, 0 and 3 with weights of 250, 500 and 250 give **500 out of 1,000**.

Report bugs in the repository’s **Issues** tab with steps and fictional data only.
See [contributing](CONTRIBUTING.md), [security reporting](SECURITY.md), and [code of conduct](CODE_OF_CONDUCT.md).

[MIT license](LICENSE) · [Dependency licenses](THIRD_PARTY_NOTICES.md)
