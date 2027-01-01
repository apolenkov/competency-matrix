# The build context is the root of the repository: the application takes the calculation from src/ and data/.
FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS builder
# Node 26 does not ship Corepack; version is verified against package.json packageManager.
RUN npm install --global --no-audit --no-fund pnpm@12.10.1
WORKDIR /app
ENV CI=true NEXT_TELEMETRY_DISABLED=1 NEXT_STANDALONE=true
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# The scripts of the repository install Git hooks; only Prisma needs its own step, it brings the migration engine.
RUN pnpm install --frozen-lockfile --ignore-scripts && pnpm rebuild @prisma/engines prisma
COPY . .
RUN node_modules/.bin/prisma generate --config web/prisma.config.ts \
  && node_modules/.bin/next build web

# Runs once before each start: changes the tables and prepares an empty database.
FROM builder AS migrate
USER node
CMD ["sh", "-c", "node web/server/setup/check-mode.ts && node_modules/.bin/prisma migrate deploy --config web/prisma.config.ts && node web/server/setup/prepare.ts"]

FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS app
WORKDIR /app
# The code belongs to root: the server runs as another user and cannot change it.
COPY --from=builder /app/web/.next/standalone ./
COPY --from=builder /app/web/.next/static ./web/.next/static
COPY --from=builder /app/data ./data
USER node
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3514
EXPOSE 3514
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3514/api/ready > /dev/null || exit 1
CMD ["node", "web/server.js"]
