#!/usr/bin/env bash
set -euo pipefail

DEPLOY_DIR="${DEPLOY_DIR:-/home/ubuntu/openlms}"
ENV_FILE="${ENV_FILE:-${DEPLOY_DIR}/.env.production}"
DEPLOY_STATE_FILE="${DEPLOY_STATE_FILE:-${DEPLOY_DIR}/.deploy.env}"
DEPLOY_TARGET="${DEPLOY_TARGET:-all}"
API_HEALTH_URL="${API_HEALTH_URL:-http://127.0.0.1:${API_HOST_PORT:-4100}/api/v1/test}"
WEB_HEALTH_URL="${WEB_HEALTH_URL:-http://127.0.0.1:${WEB_HOST_PORT:-3100}/onboarding}"

cd "${DEPLOY_DIR}"

if [ ! -f "${ENV_FILE}" ]; then
  echo "ERROR: Missing production env file at ${ENV_FILE}" >&2
  exit 1
fi

# Preserve previously deployed image tags for services not part of this release
if [ -f "${DEPLOY_STATE_FILE}" ]; then
  set -a
  # shellcheck disable=SC1090
  source "${DEPLOY_STATE_FILE}"
  set +a
fi

if [ -n "${NEW_API_IMAGE:-}" ]; then API_IMAGE="${NEW_API_IMAGE}"; fi
if [ -n "${NEW_WEB_IMAGE:-}" ]; then WEB_IMAGE="${NEW_WEB_IMAGE}"; fi
if [ -n "${NEW_WORKER_IMAGE:-}" ]; then WORKER_IMAGE="${NEW_WORKER_IMAGE}"; fi

DEFAULT_REPO_LOWER="${GHCR_REPO_LOWER:-onlyaadarsh/thecoderserver}"
export API_IMAGE="${API_IMAGE:-ghcr.io/${DEFAULT_REPO_LOWER}-api:latest}"
export WEB_IMAGE="${WEB_IMAGE:-ghcr.io/${DEFAULT_REPO_LOWER}-web:latest}"
export WORKER_IMAGE="${WORKER_IMAGE:-ghcr.io/${DEFAULT_REPO_LOWER}-worker:latest}"

cat > "${DEPLOY_STATE_FILE}" <<EOF
API_IMAGE=${API_IMAGE}
WEB_IMAGE=${WEB_IMAGE}
WORKER_IMAGE=${WORKER_IMAGE}
EOF

if [ -n "${GHCR_PULL_TOKEN:-}" ] && [ -n "${GHCR_USERNAME:-}" ]; then
  printf '%s\n' "${GHCR_PULL_TOKEN}" | docker login ghcr.io -u "${GHCR_USERNAME}" --password-stdin
fi

# Ensure shared infrastructure Docker network exists before app compose starts
if ! docker network inspect shared-infrastructure >/dev/null 2>&1; then
  echo "Creating external Docker network 'shared-infrastructure'..."
  docker network create shared-infrastructure
fi

compose_cmd=(
  docker compose
  -p openlms
  -f docker-compose.yml
  -f docker-compose.prod.yml
  --env-file "${ENV_FILE}"
  --profile app
  --profile worker
)

case "${DEPLOY_TARGET}" in
  all)
    PULL_SERVICES=(api web video-worker)
    ;;
  web)
    PULL_SERVICES=(web)
    ;;
  server|api)
    PULL_SERVICES=(api)
    ;;
  worker)
    PULL_SERVICES=(video-worker)
    ;;
  *)
    echo "ERROR: Unsupported DEPLOY_TARGET '${DEPLOY_TARGET}'" >&2
    exit 1
    ;;
esac

echo "Pulling image(s) for target '${DEPLOY_TARGET}': ${PULL_SERVICES[*]}"
"${compose_cmd[@]}" pull "${PULL_SERVICES[@]}"

if [ "${DEPLOY_TARGET}" = "all" ]; then
  echo "Deploying OpenLMS application stack (api, web, caddy, video-worker)..."
  "${compose_cmd[@]}" up -d --no-build --remove-orphans
else
  "${compose_cmd[@]}" up -d --no-build --no-deps caddy
  echo "Restarting only targeted service(s): ${PULL_SERVICES[*]}"
  "${compose_cmd[@]}" up -d --no-build --no-deps "${PULL_SERVICES[@]}"
fi

check_api="false"
check_web="false"
check_worker="false"
case "${DEPLOY_TARGET}" in
  all)
    check_api="true"
    check_web="true"
    check_worker="true"
    ;;
  web)
    check_web="true"
    ;;
  server|api)
    check_api="true"
    ;;
  worker)
    check_worker="true"
    ;;
esac

echo "Running health verification (api=${check_api}, web=${check_web}, worker=${check_worker})..."
api_ok="true"
web_ok="true"
worker_ok="true"
[ "${check_api}" = "true" ] && api_ok="false"
[ "${check_web}" = "true" ] && web_ok="false"
[ "${check_worker}" = "true" ] && worker_ok="false"

for attempt in $(seq 1 30); do
  if [ "${api_ok}" != "true" ] && curl -fsS "${API_HEALTH_URL}" >/dev/null 2>&1; then
    api_ok="true"
  fi
  if [ "${web_ok}" != "true" ] && curl -fsS "${WEB_HEALTH_URL}" >/dev/null 2>&1; then
    web_ok="true"
  fi
  if [ "${worker_ok}" != "true" ] && "${compose_cmd[@]}" ps --status running --services | grep -qx "video-worker"; then
    worker_ok="true"
  fi
  if [ "${api_ok}" = "true" ] && [ "${web_ok}" = "true" ] && [ "${worker_ok}" = "true" ]; then
    break
  fi
  echo "Attempt ${attempt}/30 (api=${api_ok}, web=${web_ok}, worker=${worker_ok}); retrying in 2s..."
  sleep 2
done

if [ "${api_ok}" != "true" ] || [ "${web_ok}" != "true" ] || [ "${worker_ok}" != "true" ]; then
  echo "ERROR: Deployment health check failed (api=${api_ok}, web=${web_ok}, worker=${worker_ok})." >&2
  "${compose_cmd[@]}" logs --tail=80 "${PULL_SERVICES[@]}" caddy || true
  exit 1
fi

echo "Deployment healthy. Pruning unused images..."
docker image prune -f >/dev/null 2>&1 || true
"${compose_cmd[@]}" ps
