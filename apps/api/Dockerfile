FROM node:22-bookworm-slim AS base

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable

WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/types/package.json packages/types/
COPY packages/theme/package.json packages/theme/
COPY packages/tsconfig/package.json packages/tsconfig/
COPY apps/api/package.json apps/api/

RUN pnpm install --filter @openlms/api... --frozen-lockfile

COPY packages/tsconfig packages/tsconfig
COPY packages/types packages/types
COPY packages/theme packages/theme
COPY apps/api apps/api

RUN pnpm --filter @openlms/types build \
  && pnpm --filter @openlms/theme build \
  && pnpm --filter @openlms/api build

ENV NODE_ENV=production
EXPOSE 4000
CMD ["node", "apps/api/dist/src/main.js"]
