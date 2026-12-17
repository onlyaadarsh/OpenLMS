# OpenLMS CI/CD Deployment Guide (Single-Server VPS Docker Stack)

This repository uses a two-stage GitHub Actions pipeline to build, test, and deploy the entire OpenLMS stack (`web`, `api`, `video-worker`, `caddy`, `mongodb`, and `redis`) onto your VPS:

1. **Continuous Integration** ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml))
   - Runs on every push, pull request, and merge group.
   - Executes shared package builds (`@openlms/types`, `@openlms/theme`), monorepo typecheck, web lint, unit/security tests across all packages, production builds, and MongoDB + Redis E2E smoke tests (`scripts/e2e-smoke.mjs`).
2. **Continuous Deployment** ([`.github/workflows/cd.yml`](../.github/workflows/cd.yml))
   - Runs automatically on `main` after **OpenLMS Mandatory CI** succeeds, or manually via **Actions → OpenLMS Production CD → Run workflow**.
   - Builds and pushes three versioned Docker images to GitHub Container Registry (GHCR):
     - `ghcr.io/aadarshbabu/thecoderserver-api:<sha>` (+ `:latest`)
     - `ghcr.io/aadarshbabu/thecoderserver-web:<sha>` (+ `:latest`)
     - `ghcr.io/aadarshbabu/thecoderserver-worker:<sha>` (+ `:latest`)
   - Syncs `docker-compose.yml`, `docker-compose.prod.yml`, `Caddyfile`, and [`scripts/deploy-vps.sh`](../scripts/deploy-vps.sh) to your VPS via SSH, pulls the new images, restarts `--profile app --profile worker`, and verifies both API (`http://127.0.0.1:4000/api/v1/test`) and Web (`http://127.0.0.1:3000/onboarding`) respond cleanly.

---

## 1. Required GitHub Repository Secrets & Variables

Configure under **GitHub → Settings → Secrets and variables → Actions**:

### Repository Secrets (Required)
| Secret | Required | Description |
| :--- | :---: | :--- |
| `VPS_HOST` | Yes | Public IP or hostname of your VPS |
| `VPS_USER` | Yes | SSH user with Docker permission (e.g. `ubuntu` or `deploy`) |
| `VPS_SSH_KEY` | Yes | Private SSH key matching `~/.ssh/authorized_keys` on your VPS |
| `VPS_PORT` | No | SSH port (defaults to `22`) |
| `VPS_DEPLOY_DIR` | No | Target directory on VPS (defaults to `/opt/openlms`) |
| `GHCR_USERNAME` | No | GitHub username for private GHCR pulls (defaults to repo owner) |
| `GHCR_PULL_TOKEN` | Cond. | GitHub PAT (`read:packages`) required if your GHCR packages are private |

### Repository Variables (Optional — defaults to `openlms.billionlogic.com`)
| Variable | Default | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_ROOT_DOMAIN` | `openlms.billionlogic.com` | Root SaaS domain baked into Next.js web build |
| `PLATFORM_BASE_DOMAIN` | `openlms.billionlogic.com` | Base tenant domain baked into Next.js web build |
| `NEXT_PUBLIC_API_URL` | `https://openlms.billionlogic.com` | Public browser origin (Caddy routes `/api/v1/*` to `api`) |
| `API_INTERNAL_URL` | `http://api:4000` | Docker internal URL used by Next.js SSR & middleware |

---

## 2. One-Time VPS Preparation (`/opt/openlms`)

1. Install Docker Engine + Docker Compose v2 and allow inbound TCP ports `80`, `443` (HTTP/HTTPS + Caddy On-Demand TLS), and `22` (SSH).
2. Create the deploy directory and place your production env file there:
   ```bash
   sudo mkdir -p /opt/openlms
   sudo chown -R "$USER:$USER" /opt/openlms
   ```
   Copy your configured `.env.production` to `/opt/openlms/.env.production` (do not commit real secrets to Git).
3. Point DNS records (`openlms.billionlogic.com`, `*.openlms.billionlogic.com` or custom tenant `CNAME` targets) to your VPS IP so Caddy (`Caddyfile`) automatically provisions HTTPS via On-Demand TLS.

---

## 3. Manual Deploys & Rollbacks

- **Manual deploy:** Go to **Actions → OpenLMS Production CD → Run workflow** (optionally pass a specific `ref` or commit SHA).
- **Rollback:** Re-run a prior successful **OpenLMS Production CD** workflow run, or trigger **Run workflow** with `ref=<previous-commit-sha>`.
