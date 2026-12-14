FROM node:22-bookworm-slim AS base

RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable

WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/types/package.json packages/types/
COPY packages/tsconfig/package.json packages/tsconfig/
COPY apps/worker/package.json apps/worker/

RUN pnpm install --filter @openlms/worker... --frozen-lockfile

COPY packages/tsconfig packages/tsconfig
COPY packages/types packages/types
COPY apps/worker apps/worker

RUN pnpm --filter @openlms/types build && pnpm --filter @openlms/worker build

ENV NODE_ENV=production
CMD ["node", "apps/worker/dist/main.js"]
