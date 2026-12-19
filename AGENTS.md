# OpenLMS Infrastructure & Deployment Preferences

Always respect the user's shared-VPS vs. local-dev infrastructure architecture when modifying Docker, networking, environment configs, or CI/CD workflows:

1. **Local Development vs. Centralized Shared Infra**
   - `compose.development.yml` stays complete for local development (`mongodb` and `redis` on `openlms-internal` without requiring any external Docker network, so `docker compose -f compose.development.yml up -d` works out of the box locally).
   - `docker-compose.yml` is strictly the app-only stack (`api`, `web`, `video-worker`) wired to `shared-infrastructure` (`shared-mongodb`, `shared-redis`) — no bundled `mongodb`, `redis`, or `caddy` containers (host Nginx terminates TLS and proxies to `127.0.0.1:4100` / `127.0.0.1:3100`).
   - Centralized monolithic shared infrastructure lives outside this repo at `/Users/aadarsh/dev/infra/common-infra` (deployed on VPS at `/opt/onelink/infra/compose.infrastructure.yml`). Do not create duplicate infra compose files inside OpenLMS.

2. **Docker Networking Model**
   - External shared network in production (`docker-compose.prod.yml`) & `common-infra/compose.infrastructure.yml`: `shared-infrastructure` (`external: true`, `name: shared-infrastructure`).
   - Private app network (`docker-compose.yml` / `docker-compose.prod.yml`): `openlms-internal` (`driver: bridge`, `name: openlms-internal`).
   - In production (`docker-compose.prod.yml`), only `api` and `video-worker` attach to `[openlms-internal, shared-infrastructure]` so they reach shared DBs/queues while `web` remains isolated on `[openlms-internal]` (preventing `api`/`web` DNS collisions with other apps on `shared-infrastructure`).

3. **Shared VPS Services on `shared-infrastructure` (`common-infra/compose.infrastructure.yml`)**
   - `shared-redis` (`redis:8-alpine`): inside `shared-infrastructure`, plain TCP listens on port `6379` with `--requirepass ${REDIS_PASSWORD}` (`redis://:<REDIS_PASSWORD>@shared-redis:6379`); external port `6379` maps to TLS port `6380`. Always connect in-network containers via `shared-redis:6379` (never `host.docker.internal:6379`, which hits TLS port `6380`).
   - `shared-mongodb` (`mongo:7`): port `27017` inside `shared-infrastructure` (`mongodb://shared-mongodb:27017/coder?directConnection=true`), bound to `127.0.0.1:27017` on host.
   - `shared-postgres` (`postgres:17-alpine`) & `shared-pgbouncer` (`shared-pgbouncer`, port `6432` TLS).
   - `shared-neo4j` (`shared-neo4j`).
   - Infrastructure reuse in `scripts/deploy-vps.sh` must stay strictly configuration-driven (`REDIS_URL` / `MONGODB_URI` in `.env.production`) and start app services with `--no-deps` so skipped infra services are never started.

4. **VPS & Build Target**
   - Production VPS architecture: ARM64 (`linux/arm64`), user `ubuntu`, deploy path `/home/ubuntu/openlms`.
   - Deployments support full-stack (`main` CI pass / `v*`) and release-scoped per-service tags (`web-v*`, `server-v*` / `api-v*`, `worker-v*`).
