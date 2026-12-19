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
COPY apps/web/package.json apps/web/

RUN pnpm install --filter @openlms/web... --frozen-lockfile

COPY packages/tsconfig packages/tsconfig
COPY packages/types packages/types
COPY packages/theme packages/theme
COPY apps/web apps/web

ARG NEXT_PUBLIC_ROOT_DOMAIN=openlms.billionlogic.com
ARG PLATFORM_BASE_DOMAIN=openlms.billionlogic.com
ARG NEXT_PUBLIC_API_URL=https://openlms.billionlogic.com
ARG API_INTERNAL_URL=http://api:4000
ARG NEXT_PUBLIC_SAAS_LANDING_URL=https://classroot.in
ARG NEXT_PUBLIC_SAAS_PRICING_URL=https://classroot.in/pricing

ENV NEXT_PUBLIC_ROOT_DOMAIN=$NEXT_PUBLIC_ROOT_DOMAIN
ENV PLATFORM_BASE_DOMAIN=$PLATFORM_BASE_DOMAIN
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV API_INTERNAL_URL=$API_INTERNAL_URL
ENV NEXT_PUBLIC_SAAS_LANDING_URL=$NEXT_PUBLIC_SAAS_LANDING_URL
ENV NEXT_PUBLIC_SAAS_PRICING_URL=$NEXT_PUBLIC_SAAS_PRICING_URL
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

RUN pnpm --filter @openlms/types build \
  && pnpm --filter @openlms/theme build \
  && node apps/web/scripts/sync-player-skin.mjs \
  && pnpm --filter @openlms/web exec next build

EXPOSE 3000
CMD ["pnpm", "--filter", "@openlms/web", "exec", "next", "start", "-H", "0.0.0.0", "-p", "3000"]
