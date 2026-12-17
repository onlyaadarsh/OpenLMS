#!/usr/bin/env bash
set -euo pipefail

DEPLOY_DIR="${DEPLOY_DIR:-/opt/openlms}"
ENV_FILE="${ENV_FILE:-${DEPLOY_DIR}/.env.production}"
API_IMAGE="${API_IMAGE:?API_IMAGE must be set}"
WEB_IMAGE="${WEB_IMAGE:?WEB_IMAGE must be set}"
WORKER_IMAGE="${WORKER_IMAGE:?WORKER_IMAGE must be set}"
API_HEALTH_URL="${API_HEALTH_URL:-http://127.0.0.1:4000/api/v1/test}"
WEB_HEALTH_URL="${WEB_HEALTH_URL:-http://127.0.0.1:3000/onboarding}"

cd "${DEPLOY_DIR}"

if [ ! -f "${ENV_FILE}" ]; then
  echo "ERROR: Missing production env file at ${ENV_FILE}" >&2
  exit 1
fi

if [ -n "${GHCR_PULL_TOKEN:-}" ] && [ -n "${GHCR_USERNAME:-}" ]; then
  printf '%s\n' "${GHCR_PULL_TOKEN}" | docker login ghcr.io -u "${GHCR_USERNAME}" --password-stdin
fi

export API_IMAGE
export WEB_IMAGE
export WORKER_IMAGE

echo "Pulling API, Web, and Video Worker images..."
docker compose \
  -f docker-compose.yml \
  -f docker-compose.prod.yml \
  --env-file "${ENV_FILE}" \
  --profile app \
  --profile worker \
  pull api web video-worker

echo "Deploying mongodb, redis, api, web, caddy, and video-worker..."
docker compose \
  -f docker-compose.yml \
  -f docker-compose.prod.yml \
  --env-file "${ENV_FILE}" \
  --profile app \
  --profile worker \
  up -d --no-build --remove-orphans

echo "Waiting for API and Web health checks..."
api_ok="false"
web_ok="false"
for attempt in $(seq 1 30); do
  if [ "${api_ok}" != "true" ] && curl -fsS "${API_HEALTH_URL}" >/dev/null 2>&1; then
    api_ok="true"
  fi
  if [ "${web_ok}" != "true" ] && curl -fsS "${WEB_HEALTH_URL}" >/dev/null 2>&1; then
    web_ok="true"
  fi
  if [ "${api_ok}" = "true" ] && [ "${web_ok}" = "true" ]; then
    break
  fi
  echo "Attempt ${attempt}/30 (api=${api_ok}, web=${web_ok}); retrying in 2s..."
  sleep 2
done

if [ "${api_ok}" != "true" ] || [ "${web_ok}" != "true" ]; then
  echo "ERROR: Health check failed after deployment (api=${api_ok}, web=${web_ok})." >&2
  docker compose \
    -f docker-compose.yml \
    -f docker-compose.prod.yml \
    --env-file "${ENV_FILE}" \
    --profile app \
    --profile worker \
    logs --tail=80 api web video-worker caddy || true
  exit 1
fi

echo "Deployment healthy. Pruning unused images..."
docker image prune -f >/dev/null 2>&1 || true

docker compose \
  -f docker-compose.yml \
  -f docker-compose.prod.yml \
  --env-file "${ENV_FILE}" \
  --profile app \
  --profile worker \
  ps
