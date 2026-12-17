# OpenLMS CI/CD Deployment Guide (Release-Scoped & Single-Server VPS)

This repository uses a two-stage GitHub Actions pipeline to test, build, and deploy OpenLMS (`web`, `api`, `video-worker`, `caddy`, `mongodb`, and `redis`) onto your VPS with independent release-tag control per component.

---

## 1. Release Tag & Trigger Strategy

| Trigger / Tag | Builds | Deploys & Restarts on VPS |
| :--- | :--- | :--- |
| GitHub Release `web-v*` (e.g. `web-v1.0.0`) | `apps/web` only | `web` only (leaves `api` & `video-worker` untouched) |
| GitHub Release `server-v*` or `api-v*` (e.g. `server-v1.0.0`) | `apps/api` only | `api` only (leaves `web` & `video-worker` untouched) |
| GitHub Release `worker-v*` (e.g. `worker-v1.0.0`) | `apps/worker` only | `video-worker` only (leaves `web` & `api` untouched) |
| GitHub Release `v*` or `all-v*` (e.g. `v1.0.0`) | `api`, `web`, `worker` | Full stack (`api`, `web`, `video-worker`, `caddy`, `mongodb`, `redis`) |
| Push to `main` (after **OpenLMS Mandatory CI** passes) | `api`, `web`, `worker` | Full stack |
| Manual (`workflow_dispatch`) | Chosen `target` (`all`, `web`, `server`, `worker`) | Chosen service(s) only |

[`scripts/deploy-vps.sh`](../scripts/deploy-vps.sh) saves each service's active image tag in `/home/ubuntu/openlms/.deploy.env` on your VPS, so releasing `web-v1.0.1` never overwrites or resets the running `api` or `video-worker` release tags.

---

## 2. Required GitHub Repository Secrets & Variables

Configure under **GitHub → Settings → Secrets and variables → Actions**:

### Repository Secrets
| Secret | Required | Description |
| :--- | :---: | :--- |
| `VPS_HOST` | Yes | Public IP or hostname of your VPS |
| `VPS_USER` | Yes | SSH user with Docker permission (e.g. `ubuntu` or `deploy`) |
| `VPS_SSH_KEY` | Yes | Private SSH key matching `~/.ssh/authorized_keys` on your VPS |
| `VPS_PORT` | No | SSH port (defaults to `22`) |
| `VPS_DEPLOY_DIR` | No | Target directory on VPS (defaults to `/home/ubuntu/openlms`) |
| `GHCR_USERNAME` | No | GitHub username for private GHCR pulls (defaults to repo owner) |
| `GHCR_PULL_TOKEN` | Cond. | GitHub PAT (`read:packages`) required if your GHCR packages are private |

### Repository Variables (Optional — defaults to `openlms.billionlogic.com`)
| Variable | Default | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_ROOT_DOMAIN` | `openlms.billionlogic.com` | Root SaaS domain baked into Next.js web build |
| `PLATFORM_BASE_DOMAIN` | `openlms.billionlogic.com` | Base tenant domain baked into Next.js web build |
| `NEXT_PUBLIC_API_URL` | `https://openlms.billionlogic.com` | Public browser origin (Caddy routes `/api/v1/*` to `api`) |
| `API_INTERNAL_URL` | `http://api:4000` | Docker internal URL used by Next.js SSR & middleware |
| `DOCKER_PLATFORMS` | `linux/arm64` | Target Docker platform(s) (defaults to `linux/arm64` for ARM64 VPS; set to `linux/amd64` or `linux/amd64,linux/arm64` if needed) |

---

## 3. One-Time VPS Preparation (`/home/ubuntu/openlms`)

1. Install Docker Engine + Docker Compose v2 and allow inbound TCP ports `80`, `443` (HTTP/HTTPS + Caddy On-Demand TLS), and `22` (SSH).
2. Create the deploy directory and place your production env file there:
   ```bash
   mkdir -p /home/ubuntu/openlms
   ```
   Copy your configured `.env.production` to `/home/ubuntu/openlms/.env.production` (do not commit real secrets to Git).
   - **Shared Infra (`common-infra` on `shared-infrastructure`):** `api` and `video-worker` attach directly to the external `shared-infrastructure` Docker network (`web` and `caddy` stay isolated on `openlms-internal`).
   - To reuse your shared `shared-redis` container over `shared-infrastructure` (plain TCP `6379` inside the network, NOT TLS port `6380`), set in `/home/ubuntu/openlms/.env.production`:
     ```env
     REDIS_URL=redis://:<REDIS_PASSWORD>@shared-redis:6379
     ```
   - To reuse your centralized MongoDB on `shared-infrastructure` (`shared-mongodb` from `common-infra/compose.infrastructure.yml`), set `MONGODB_URI=mongodb://shared-mongodb:27017/coder?directConnection=true`. Otherwise `scripts/deploy-vps.sh` starts `mongodb` from `docker-compose.yml` when `MONGODB_URI` points to `mongodb://mongodb:...`.
3. Point DNS records (`openlms.billionlogic.com`, `*.openlms.billionlogic.com` or custom tenant `CNAME` targets) to your VPS IP so Caddy (`Caddyfile`) automatically provisions HTTPS via On-Demand TLS.

---

## 4. Fast Per-Service Rollbacks

Because every release tag pushes an immutable GHCR tag (`web-v1.0.0`, `server-v1.0.0`, `worker-v1.0.0`):
- **Rollback Frontend only:** Re-run the previous `web-v*` release workflow or run **Actions → OpenLMS Production CD → Run workflow** with `target=web` and `ref=web-v1.0.0`.
- **Rollback Backend API only:** Run **OpenLMS Production CD** with `target=server` and `ref=server-v1.0.0`.
- **Rollback Worker only:** Run **OpenLMS Production CD** with `target=worker` and `ref=worker-v1.0.0`.
