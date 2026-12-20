# ClassRoot (`classroot.in`) Production Deployment Runbook

Final deployment checklist for:
- **`apps/landing`** (`classroot.in`, `www.classroot.in`) on **Vercel**
- **`apps/web`**, **`apps/api`**, **`video-worker`**, **`redis`**, **`mongodb`** on your **VPS behind Nginx**
- **`openlms.billionlogic.com`** kept as the public open-source demo showcase

---

## Architecture Summary

| Domain | App | Host | Role |
| :--- | :--- | :--- | :--- |
| `classroot.in` / `www.classroot.in` | `apps/landing` | **Vercel** | Marketing site, plan catalog & Cashfree checkout |
| `app.classroot.in` | `apps/web` | **VPS + Nginx** (`127.0.0.1:3100`) | SaaS login, workspace, onboarding & **creator Studio** (`app.classroot.in/<slug>/studio`) |
| `*.classroot.in` | `apps/web` | **VPS + Nginx** (`127.0.0.1:3100`) | **Student storefront** (e.g. `my-academy.classroot.in`) |
| `api.classroot.in` | `apps/api` | **VPS + Nginx** (`127.0.0.1:4100`) | NestJS API, auth, billing webhooks, plan sync |
| *(background)* | `apps/worker` | **VPS** (internal) | FFmpeg HLS video transcoding worker |
| `cname.classroot.in` | DNS CNAME target | **VPS + Nginx** | Tenant custom domain target |
| `openlms.billionlogic.com` | *(existing)* | *(existing)* | Public open-source demo showcase (`SHOWCASE_DEMO_HOSTS`) |

> **Important:** Because **Nginx** owns ports `80` and `443` on your VPS, do **not** start the `caddy` / `caddy-api` Docker containers.

> **Container networking:** The web and API containers must share `openlms-internal`; server-rendered tenant pages resolve tenants through `API_INTERNAL_URL=http://api:4000`. Nginx continues to reach the web/API through their loopback-published ports.

---

## Phase 1: Prepare Secrets & External Services

### 1.1 Generate Fresh Production Secrets
Run locally (save securely in your password manager):

```bash
openssl rand -hex 32   # -> JWT_SECRET_KEY
openssl rand -hex 32   # -> CREDENTIALS_ENCRYPTION_KEY
openssl rand -hex 32   # -> HLS_STREAM_SIGNING_SECRET
```

### 1.2 MongoDB Atlas (or VPS MongoDB)
- Database name: `classroot`
- If using Atlas, whitelist your **VPS public IP** under Network Access.
- Copy the connection string for `MONGODB_URI`.

### 1.3 Cloudflare R2 / AWS S3 Bucket
- Create a bucket for course videos, thumbnails, PDFs, and avatars.
- Add CORS policy allowing `https://app.classroot.in` and `https://*.classroot.in` (`GET`, `PUT`, `POST`, `HEAD`, headers `*`).
- Create an API token/key pair with read/write access to the bucket.

### 1.4 Cashfree Production Credentials
- From Cashfree Merchant Dashboard (Production mode), grab:
  - `PLATFORM_CASHFREE_CLIENT_ID`
  - `PLATFORM_CASHFREE_CLIENT_SECRET`
  - `PLATFORM_CASHFREE_WEBHOOK_SECRET`
- You will set the webhook URL in Phase 6 after the API is live.

---

## Phase 2: Configure DNS for `classroot.in`

| Type | Name | Target / Value | Host | Proxy (Cloudflare) |
| :--- | :--- | :--- | :--- | :--- |
| `A` | `@` | `76.76.21.21` *(or Vercel's prompted IP)* | **Vercel** (`apps/landing`) | DNS only (gray) |
| `CNAME` | `www` | `cname.vercel-dns.com` | **Vercel** (`apps/landing`) | DNS only (gray) |
| `A` | `app` | `<YOUR_VPS_IP>` | **VPS + Nginx** (`apps/web`) | DNS only (gray) |
| `A` | `*` | `<YOUR_VPS_IP>` | **VPS + Nginx** (`apps/web`) | DNS only (gray) |
| `A` | `api` | `<YOUR_VPS_IP>` | **VPS + Nginx** (`apps/api`) | DNS only (gray) |
| `A` | `cname` | `<YOUR_VPS_IP>` | **VPS + Nginx** (custom domains) | DNS only (gray) |

Verify DNS propagation:
```bash
dig +short classroot.in
dig +short app.classroot.in
dig +short api.classroot.in
dig +short cname.classroot.in
```

---

## Phase 3: Deploy Web, API & Video Worker on VPS

### 3.1 Pull Latest Code & Configure `.env`
```bash
ssh <user>@<YOUR_VPS_IP>
cd /path/to/OpenLMS
git pull origin main
```

Copy your `.env.production` to `.env` on the VPS and confirm the key values:

```env
NODE_ENV=production
PORT=4000
LOG_LEVEL=info
LOG_FORMAT=json
LOG_TO_FILE=false
LOG_APP_NAME=openlms-api

# Domains & URLs
API_DOMAIN=api.classroot.in
CLIENT_HOMEPAGE=https://app.classroot.in
PLATFORM_BASE_DOMAIN=classroot.in
PLATFORM_APP_URL=https://app.classroot.in
API_PUBLIC_URL=https://api.classroot.in
CORS_ORIGINS=https://classroot.in,https://www.classroot.in,https://app.classroot.in

# Web container build/runtime vars
NEXT_PUBLIC_ROOT_DOMAIN=classroot.in
NEXT_PUBLIC_APP_URL=https://app.classroot.in
NEXT_PUBLIC_API_URL=https://api.classroot.in
API_INTERNAL_URL=http://api:4000
NEXT_PUBLIC_SAAS_LANDING_URL=https://classroot.in
NEXT_PUBLIC_SAAS_PRICING_URL=https://classroot.in/pricing

# SaaS Mode, Shared Auth Cookie & Plan Catalog
SAAS_PLANS_ENABLED=true
AUTH_COOKIE_DOMAIN=.classroot.in
SHOWCASE_DEMO_HOSTS=openlms.billionlogic.com
PLATFORM_PLANS_CONFIG_PATH=apps/api/plans.config.json

# Custom Domains
CUSTOM_DOMAINS_ENABLED=true
CUSTOM_DOMAIN_CNAME_TARGET=cname.classroot.in
VERCEL_EDGE_ROUTING_ENABLED=false
VERCEL_CNAME_TARGET=cname.vercel-dns.com

# Cashfree Production Billing
PLATFORM_BILLING_PROVIDER=cashfree
PLATFORM_BILLING_MODE=production
PLATFORM_CASHFREE_CLIENT_ID=<CASHFREE_PROD_CLIENT_ID>
PLATFORM_CASHFREE_CLIENT_SECRET=<CASHFREE_PROD_CLIENT_SECRET>
PLATFORM_CASHFREE_WEBHOOK_SECRET=<CASHFREE_PROD_WEBHOOK_SECRET>

# MongoDB & Redis
MONGODB_URI=mongodb+srv://<USER>:<PASSWORD>@<CLUSTER>.mongodb.net/classroot?retryWrites=true&w=majority
DB_NAME=classroot
REDIS_URL=redis://redis:6379
VIDEO_QUEUE_NAME=video-transcoding

# Security Secrets
JWT_SECRET_KEY=<OPENSSL_HEX_32>
JWT_EXPIRATION_TIME=24h
CREDENTIALS_ENCRYPTION_KEY=<OPENSSL_HEX_32>
HLS_STREAM_SIGNING_SECRET=<OPENSSL_HEX_32>

# Object Storage (R2 / S3)
STORAGE_PROVIDER=r2
S3_ENDPOINT=https://<CLOUDFLARE_ACCOUNT_ID>.r2.cloudflarestorage.com
AWS_REGION=auto
AWS_BUCKET_NAME=<R2_OR_S3_BUCKET_NAME>
AWS_ACCESS_KEY_ID=<STORAGE_ACCESS_KEY_ID>
AWS_SECRET_ACCESS_KEY=<STORAGE_SECRET_ACCESS_KEY>

# Video Worker Tuning
WORKER_CONCURRENCY=1
FFMPEG_THREADS=2
HLS_DELIVERY_MODE=manifest_rewrite

# Platform Default SMTP (fallback when a tenant has no white-label SMTP)
SMTP_HOST=<SMTP_HOST>
SMTP_PORT=587
SMTP_USER=<SMTP_USER>
SMTP_PASS=<SMTP_PASSWORD>
SMTP_FROM=openlms@billionlogic.com
```

### 3.2 Launch Containers Explicitly (Skipping Caddy)
```bash
docker compose up -d --build api web video-worker
```

Verify containers and API:
```bash
docker compose ps
docker compose logs -n 50 api
docker compose logs -n 50 web
curl -i http://127.0.0.1:4100/api/v1/platform-plans
```

---

## Phase 4: Configure Nginx & SSL on VPS (Certbot)

### 4.1 Create `/etc/nginx/sites-available/classroot.in`

```nginx
# 1. NestJS Backend API (api.classroot.in)
server {
    listen 80;
    server_name api.classroot.in;

    client_max_body_size 100m;

    # SSE video transcoding progress stream
    location /api/v1/videos/events/stream {
        proxy_pass http://127.0.0.1:4100;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 3600s;
    }

    location / {
        proxy_pass http://127.0.0.1:4100;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}

# 2. SaaS App & Wildcard Student Storefronts (app.classroot.in, *.classroot.in)
server {
    listen 80;
    server_name app.classroot.in *.classroot.in cname.classroot.in;

    client_max_body_size 100m;

    # SSE video transcoding progress stream
    location /api/v1/videos/events/stream {
        proxy_pass http://127.0.0.1:4100;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 3600s;
    }

    # Same-origin proxy for auth cookies & tenant Google OAuth callbacks
    location /api/v1/ {
        proxy_pass http://127.0.0.1:4100;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        proxy_pass http://127.0.0.1:3100;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Enable and reload Nginx:
```bash
sudo ln -s /etc/nginx/sites-available/classroot.in /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

### 4.2 Issue SSL Certificates with Certbot

For explicit hostnames:
```bash
sudo certbot --nginx -d app.classroot.in -d api.classroot.in -d cname.classroot.in
```

For **wildcard student subdomains** (`*.classroot.in`), Certbot requires a **DNS-01 challenge**:
```bash
sudo certbot certonly --manual --preferred-challenges dns -d "*.classroot.in"
```
*(Or automate renewals with your DNS provider's Certbot plugin, e.g. `certbot-dns-cloudflare`.)*

---

## Phase 5: Deploy `apps/landing` on Vercel (`classroot.in`)

1. Import the repo in **Vercel**.
2. Set **Root Directory** to `apps/landing` (uses `apps/landing/vercel.json`).
3. Add **Environment Variables** (Production) — matching `apps/landing/.env.production`:
   ```env
   NODE_ENV=production
   NEXT_PUBLIC_SAAS_DOMAIN=classroot.in
   NEXT_PUBLIC_APP_CONSOLE_URL=https://app.classroot.in
   NEXT_PUBLIC_OPENLMS_DEMO_URL=https://openlms.billionlogic.com
   NEXT_PUBLIC_API_URL=https://api.classroot.in
   API_INTERNAL_URL=https://api.classroot.in
   ```
4. Under **Domains**, attach `classroot.in` and `www.classroot.in` (redirect `www` → `classroot.in`).
5. Deploy.

---

## Phase 6: Configure Cashfree Webhook

In Cashfree Merchant Dashboard → **Developers → Webhooks**:
- **URL**: `https://api.classroot.in/api/v1/platform-billing/webhook`
- **Events**: Payment Success, Payment Failed, User Dropped.
- Confirm the signing secret matches `PLATFORM_CASHFREE_WEBHOOK_SECRET` on your VPS.

---

## Phase 7: Post-Deploy Smoke Test Checklist

- [ ] `https://api.classroot.in/api/v1/platform-plans` returns live plan catalog JSON.
- [ ] `https://classroot.in` (Vercel) loads marketing page and live pricing cards from the API.
- [ ] **"Try Demo"** opens `https://openlms.billionlogic.com` cleanly.
- [ ] Sign up on `https://classroot.in` → complete checkout → redirects to `https://app.classroot.in`.
- [ ] Session cookie works across `classroot.in` and `app.classroot.in` (no re-login needed).
- [ ] Create an academy → **Studio** opens at `https://app.classroot.in/<slug>/studio`, **View Live Academy** opens `https://<slug>.classroot.in`.
- [ ] Plan badge (`Starter` / `Pro` / `Platinum`) displays in Studio sidebar and limits enforce properly.
- [ ] Student login (email/password or tenant Google OAuth) redirects to `/` with initials avatar fallback when no photo loads.
- [ ] Upload a short test video in Studio → verify `video-worker` transcodes HLS (`docker compose logs -n 50 video-worker`).
- [ ] Verify theme toggle produces zero hydration errors in browser console.
