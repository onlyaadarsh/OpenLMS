# OpenLMS

An open-source, white-label multi-tenant Learning Management System (LMS) built for academies, training businesses, cohorts, corporate compliance, and developer/enterprise integrations.

Each organization runs on an isolated workspace with custom domains, live-themed storefront & course player, multi-gateway checkout, PDF/QR certificates, BYOK AI copilots, RAG study tutor with lesson citations, signed webhooks, SCORM 1.2/xAPI interoperability, and headless/embeddable course APIs.

---

## Monorepo Architecture

```text
OpenLMS/
├── apps/
│   ├── api/                 # NestJS 10 + Mongoose/MongoDB + Redis/Memory Cache + Storage + PDF/AI/SCORM
│   └── web/                 # Next.js 15 App Router + Tailwind CSS + shadcn/ui (Storefront, Player & Admin Studio)
├── packages/
│   ├── types/               # @openlms/types — Shared Zod schemas, RBAC roles/permissions, domain DTOs
│   ├── theme/               # @openlms/theme — WCAG 2.1 contrast checker, CSS var compiler, starter presets
│   └── tsconfig/            # @openlms/tsconfig — Shared TypeScript configs
├── docs/
│   ├── OPENLMS_ARCHITECTURE.md     # Architectural blueprint & security/roadmap design
│   └── IMPLEMENTATION_GUIDE.md     # Implemented modules, API endpoints, schemas & routes
├── compose.development.yml  # Local dev MongoDB 7 + Redis 7 + app services
├── docker-compose.yml       # Production/shared-infra app stack (api, web, worker, caddy)
├── pnpm-workspace.yaml
└── turbo.json
```

---

## Core Capabilities

- **Multi-Tenant Isolation & RBAC:** Tenant resolution by subdomain/custom domain or slug (`x-tenant-host` / `x-tenant-slug`), Mongoose `tenantScopePlugin` scoping, and granular role permissions (`TENANT_OWNER`, `TENANT_ADMIN`, `INSTRUCTOR`, `REVIEWER`, `LEARNER`).
- **Domain-Agnostic Course Engine & Player:** Courses, modules, and multi-format lessons (`video`, `article`, `document`, `quiz`, `assignment`, `audio`, `live`) with signed asset downloads (`local` or S3-compatible storage) and rule-based completion tracking.
- **No-Code Customizer Studio (`/studio`):**
  - Brand colors, fonts, layout blocks, and copy overrides with automatic WCAG 2.1 contrast verification & auto-fix (`/studio/theme`).
  - Multi-gateway payments (`/studio/payments`) supporting **ePay Standard Protocol**, **Razorpay**, **Stripe**, **PayPal**, and **Manual/Invoice** with AES-256-GCM encrypted credentials and idempotent webhooks.
  - Branded PDF certificates (`pdf-lib`) with QR verification (`/verify/[credentialId]`) and tenant-branded emails (`/studio/certificates`).
  - Custom domain binding with DNS `CNAME`/TXT verification (`/studio/settings`) plus dynamic `sitemap.xml`, `robots.txt`, and JSON-LD `Course` metadata.
- **BYOK AI Copilots & Grounded RAG Study Tutor (`/studio/ai`, `/learn/[courseSlug]`):**
  - Supports **Google Gemini**, **OpenAI**, **Anthropic**, and **OpenAI-Compatible** endpoints with encrypted BYOK keys, rate limits, and monthly token quotas.
  - Course outline, quiz/summary, and theme copy copilots for creators, plus hybrid RAG chunking (`knowledge_chunks`) and an in-player AI Study Tutor returning clickable lesson citations strictly filtered by learner enrollment.
- **Ecosystem Integrations (`/studio/integrations`):**
  - Signed HMAC-SHA256 outbound webhooks (`enrollment.created`, `course.completed`, `certificate.issued`) with delivery logs and test pings.
  - Scoped headless API keys (`X-API-Key`) for `/api/v1/public/headless/*`.
  - SCORM 1.2 `.zip` package export, `imsmanifest.xml` import, xAPI statement ingestion, and iframe-ready course widgets (`/embed/course/[slug]`).

---

## Quick Start

### 1. Prerequisites

- **Node.js** >= 20
- **pnpm** `10.x`
- **MongoDB** (and optional **Redis**) — included in [`compose.development.yml`](./compose.development.yml) for local dev (or shared via `common-infra` in production)

### 2. Install & Configure Environment

```bash
pnpm install
cp apps/api/.env.example apps/api/.env.development
cp apps/web/.env.example apps/web/.env.local
```

Key environment variables in `apps/api/.env.development`:

| Variable | Purpose | Default / Example |
| --- | --- | --- |
| `PORT` | NestJS API HTTP port | `4000` |
| `MONGODB_URI` | Direct MongoDB connection URI (dev falls back to `mongodb://localhost:27017/<DB_NAME>?directConnection=true`) | `mongodb://localhost:27017/openlms?directConnection=true` |
| `REDIS_URL` | Redis URL (falls back to in-memory TTL cache if unset) | `redis://localhost:6379` |
| `JWT_SECRET_KEY` | JWT signing secret | Required |
| `CREDENTIALS_ENCRYPTION_KEY` | Secret key for AES-256-GCM gateway/AI/webhook encryption | Required in production |
| `STORAGE_PROVIDER` | `local` or `s3` | `local` |
| `CLIENT_HOMEPAGE` | Allowed CORS origin & default verify base URL | `http://localhost:3000` |
| `PLATFORM_BASE_DOMAIN` | Base wildcard subdomain for multi-tenant routing | `openlms.local` |

### 3. Start Local Infrastructure & Dev Servers

```bash
# Optional: start local MongoDB & Redis via Docker for development
docker compose -f compose.development.yml up -d

# Build shared workspace packages first (if not yet built)
pnpm --filter @openlms/types --filter @openlms/theme build

# Start both API (:4000) and Web (:3000)
pnpm dev
```

Or run apps individually:

```bash
pnpm dev:api   # NestJS API on http://localhost:4000 (Swagger docs at /api)
pnpm dev:web   # Next.js frontend on http://localhost:3000
```

### 4. Key URLs (Local Development)

- **Onboarding / Create Tenant:** `http://localhost:3000/onboarding`
- **Tenant Storefront & Catalog:** `http://localhost:3000/sites/<tenant-slug>/courses`
- **Admin Studio:** `http://localhost:3000/sites/<tenant-slug>/studio`
- **Course Player & AI Tutor:** `http://localhost:3000/sites/<tenant-slug>/learn/<course-slug>`
- **Embeddable Course Card:** `http://localhost:3000/sites/<tenant-slug>/embed/course/<course-slug>`
- **Certificate Verification:** `http://localhost:3000/verify/<credential-id>`
- **API Swagger Docs:** `http://localhost:4000/api`

---

## Testing, CI Gates & Builds

All branches pushed and pull requests merged run mandatory quality gates via [OpenLMS Mandatory CI](.github/workflows/ci.yml) and local Git [pre-push hook](.githooks/pre-push):

- **`mandatory-quality-gates`:** Shared package builds, strict TypeScript (`pnpm typecheck`), Next.js ESLint, Vitest + all NestJS Jest suites (`pnpm test` including `mandatory-production-gates.spec.ts`), and production builds (`pnpm build`).
- **`e2e-smoke-mongo-redis`:** Spins up live MongoDB 7 + Redis 7 services, boots the built NestJS API + Next.js server, and executes [`scripts/e2e-smoke.mjs`](scripts/e2e-smoke.mjs).

```bash
# Run the full mandatory verification suite locally (mirrors CI job 1)
pnpm ci:verify

# Run end-to-end smoke checks against running local API (:4010) & Web (:3010)
pnpm test:e2e:smoke
```

> **Branch Protection Recommendation:** In GitHub repository settings → Branches → Branch protection rules (`main`), enable **"Require status checks to pass before merging"** and mark **`Typecheck, Lint, Unit & Security Gates`** and **`End-to-End Integration Smoke (MongoDB + Redis + API + Web)`** as required checks.

---

## Documentation

- [Implementation Guide](docs/IMPLEMENTATION_GUIDE.md) — Detailed reference of all implemented modules, routes, and security mechanisms.
- [Architecture Blueprint](docs/OPENLMS_ARCHITECTURE.md) — Target system design and phased roadmap.
