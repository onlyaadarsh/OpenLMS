# OpenLMS Implementation Guide

This document describes the architecture, modules, database schemas, API surface, frontend routes, and security controls actually implemented in this repository across **Phase 1**, **Phase 2**, and **Phase 3**. For the high-level architectural blueprint, see [OPENLMS_ARCHITECTURE.md](./OPENLMS_ARCHITECTURE.md).

---

## 1. Monorepo Layout & Layering Conventions

| Package / App | Path | Responsibility |
| --- | --- | --- |
| `@openlms/types` | `packages/types/src/` | Shared Zod schemas, enums, RBAC permission maps, and TypeScript contracts |
| `@openlms/theme` | `packages/theme/src/` | Pure TypeScript theme compiler, WCAG 2.1 contrast validator/auto-fixer, starter presets, and copy resolver |
| `@openlms/tsconfig` | `packages/tsconfig/` | Shared TypeScript compiler configurations |
| `@openlms/api` | `apps/api/src/` | NestJS modular monolith + Mongoose/MongoDB + Redis/in-memory cache + local/S3 storage |
| `@openlms/web` | `apps/web/src/` | Next.js 15 App Router frontend, hostname/subdomain middleware, Admin Studio, Storefront, and Player |

### Backend Clean Layering Convention
Every domain module in `apps/api/src/modules/` separates responsibilities strictly into:
1. **Controller** (`*.controller.ts`) — HTTP routing, `JwtAuthGuard`, `TenantGuard`, `PermissionGuard` / `ApiKeyGuard`, and `ZodValidationPipe` validation.
2. **Service** (`*.service.ts`) — business logic, caching, cross-module coordination, and error mapping.
3. **Repository** (`repository/*.repository.ts`) — all Mongoose model queries (`find`, `create`, `findOneAndUpdate`, aggregations), keeping business services free of raw database queries.
4. **Schema** (`schemas/*.schema.ts` or `schema/*.schema.ts`) — Mongoose schemas scoped with `tenantScopePlugin` and compound indexes starting with `tenant_id`.
5. **Adapters** (`adapters/*.ts`) — pluggable strategy implementations (`PaymentGatewayAdapter`, `AiProviderAdapter`, `VectorStoreAdapter`, `StorageAdapter`, `ScormAdapter`).

---

## 2. Phase 1 — Multi-Tenant Foundation & Core LMS MVP

### 2.1 Multi-Tenancy, Auth & RBAC
- **Request Context & Tenant Isolation (`apps/api/src/modules/common/`, `apps/api/src/db/plugins/tenant-scope.plugin.ts`):**
  - `RequestContextMiddleware` / `RequestContextInterceptor` populates an `AsyncLocalStorage` context per request (`tenantId`, `tenantSlug`, `host`, `actor`, `requestId`).
  - `TenantGuard` resolves the workspace from `x-tenant-slug` or `x-tenant-host` headers.
  - `tenantScopePlugin` automatically injects `tenant_id` filtering on tenant-scoped Mongoose queries.
- **Tenant & Membership (`apps/api/src/modules/tenant/`, `apps/api/src/modules/membership/`, `apps/api/src/modules/auth/`):**
  - Workspace provisioning (`POST /api/v1/tenants`) creates the `Tenant`, initializes a `TenantDomain` subdomain record, seeds default published theme, and assigns `TenantRole.TENANT_OWNER` to the founding user.
  - Role-based access control (`packages/types/src/rbac.ts`): `TENANT_OWNER`, `TENANT_ADMIN`, `INSTRUCTOR`, `REVIEWER`, and `LEARNER` mapped via `TenantRolePermissions` and enforced with `@RequirePermissions(...)` + `PermissionGuard`.

### 2.2 Domain-Agnostic Course Engine & Enrollments
- **Courses, Modules & Lessons (`apps/api/src/modules/course/`):**
  - Separate `courses`, `modules`, and `lessons` collections supporting `video`, `article`, `document`, `quiz`, `assignment`, `audio`, and `live` content types.
  - Admin management endpoints (`/api/v1/courses/manage/list`, `/api/v1/courses/manage/:courseId`, `POST /api/v1/courses`, modules/lessons CRUD, `POST /api/v1/courses/:id/publish`) and cached public catalog endpoints (`GET /api/v1/courses`, `GET /api/v1/courses/:slug`).
- **Enrollments & Protected Lesson Access (`apps/api/src/modules/enrollment/`):**
  - Free self-enrollment (`POST /api/v1/enrollments/courses/:courseId`), admin enrollment, and paid enrollment hooks.
  - Protected lesson delivery (`GET /api/v1/enrollments/courses/:courseId/lessons/:lessonId/access`) verifies instructor permission, free-preview status, or active enrollment before issuing signed download URLs via `StorageAdapter` (local filesystem driver or S3-compatible bucket).
  - Progress tracking (`PUT /api/v1/enrollments/courses/:courseId/lessons/:lessonId/progress`) recalculates `progress_percent`, evaluates `CompletionRule` (`all_lessons` vs. `percentage`), marks the enrollment `completed`, and auto-issues certificates when enabled.

### 2.3 Multi-Tenant Next.js Routing & UI Segregation
- **Middleware (`apps/web/src/middleware.ts`, `apps/web/src/lib/tenant-routing.ts`):** Rewrites custom domains and tenant subdomains onto `/sites/[tenant]/...` while preserving `/sites/<slug>` path-based navigation during local development.
- **Role-Segregated Experiences:**
  - **Public Storefront & Learner App (`apps/web/src/components/tenant/SiteChrome.tsx`):** Tenant landing page, course catalog (`/courses`), course detail (`/courses/[slug]`), enrolled learner dashboard (`/my-learning`), and interactive course player (`/learn/[courseSlug]`).
  - **Dedicated Admin Studio (`apps/web/src/components/studio/StudioShell.tsx`):** Persistent left-sidebar workspace restricted to Studio roles (`TENANT_OWNER`, `TENANT_ADMIN`, `INSTRUCTOR`) housing Overview, Courses, New Course, Brand & Theme, Payments & Billing, Certificates & Emails, AI Copilot & Keys, Integrations & API, and Settings & Domains.

---

## 3. Phase 2 — Customizer Studio, Monetization, Certificates & Custom Domains

### 3.1 White-Label Customizer Studio (`apps/api/src/modules/theme/`, `packages/theme/`)
- Draft/published versioning and rollback (`theme_configs`, `theme_versions`) under `/api/v1/themes/*`.
- Pure-TS theme compiler compiles validated colors, typography, radii, layout, and copy overrides into scoped CSS variables injected at SSR in `apps/web/src/app/sites/[tenant]/layout.tsx` (zero-FOUC).
- Includes starter industry presets, automatic WCAG 2.1 contrast ratio auditing (`>= 4.5:1`), one-click accessible color auto-fix, and split-screen live preview (`apps/web/src/app/sites/[tenant]/studio/theme/page.tsx`).

### 3.2 Multi-Gateway Payments & Coupons (`apps/api/src/modules/payment/`)
- **Pluggable Registry (`PaymentGatewayRegistry`):**
  - Built-in adapters for **ePay Standard Protocol** (`EpayStandardAdapter`), **Razorpay**, **Stripe**, **PayPal**, and **Manual/Invoice**.
  - Tenant gateway credentials (`payment_gateway_configs`) are encrypted at rest with **AES-256-GCM** (`CredentialEncryptionService`) and masked (`••••XXXX`) on read endpoints; outbound ePay endpoints pass `assertSafeGatewayUrl` SSRF checks.
- **Checkout, Coupons & Webhooks:**
  - Coupon creation & discount calculation (`Coupon` schema, fixed/percentage rules, usage caps).
  - Order lifecycle (`orders`), checkout initiation (`POST /api/v1/payments/checkout`), server-side verification (`POST /api/v1/payments/orders/:orderId/verify`), and tenant-scoped idempotent webhook/callback handling (`/api/v1/webhooks/payments/:tenantId/:provider`) using constant-time HMAC signature checks.
  - Managed via Studio (`/studio/payments`).

### 3.3 Certificates & Branded Transactional Emails
- **Certificates (`apps/api/src/modules/certificate/`):**
  - Declarative template configuration inside `ThemeConfig.certificateTemplate`.
  - PDF generation via `pdf-lib` + QR verification codes via `qrcode` (`CertificatePdfGenerator`).
  - Issuance, PDF download (`GET /api/v1/certificates/:credentialId/pdf`), revocation, and public verification routes (`/verify/[credentialId]` and `/sites/[tenant]/verify/[credentialId]`).
- **Notifications (`apps/api/src/modules/notification/`):**
  - Branded HTML email rendering using tenant colors, logo, and academy name for enrollment and certificate events; logs simulated audit records cleanly when `SMTP_HOST` is unconfigured.
  - Managed via Studio (`/studio/certificates`).

### 3.4 Custom Domains, SSR Caching & Dynamic SEO
- Custom domain management (`POST /api/v1/tenants/current/domains`, DNS `CNAME`/TXT verification via `node:dns/promises`, set primary domain, On-Demand TLS deployment guidance for Caddy/Cloudflare/Vercel in `/studio/settings`).
- On-demand cache tag invalidation (`POST /api/revalidate`) plus dynamic `sitemap.xml`, `robots.txt`, OpenGraph metadata, and JSON-LD `Course` structured data.

---

## 4. Phase 3 — AI Copilots, RAG Study Tutor & Integration Ecosystem

### 4.1 Multi-Provider AI Gateway & Creator Copilots (`apps/api/src/modules/ai/`)
- **Provider Registry (`AiProviderRegistry`):** Unified `AiProviderAdapter` implementations for **Google Gemini**, **OpenAI**, **Anthropic**, and **OpenAI-Compatible** endpoints (Ollama, vLLM, Groq, OpenRouter).
- **BYOK Security, Rate Limits & Quotas (`AiConfigService`, `AiQuotaService`):**
  - Tenant API keys are encrypted with `CredentialEncryptionService` and masked on admin reads.
  - Enforces per-minute sliding rate limits and monthly token quotas (`ai_usage_logs`).
- **Creator Copilots (`/api/v1/ai/copilot/*` + `/studio/ai`):**
  - `POST /api/v1/ai/copilot/course-outline` — Generates structured modules and lessons for any domain.
  - `POST /api/v1/ai/copilot/quiz-summary` — Generates summaries, key takeaways, and multiple-choice self-checks directly in the course editor.
  - `POST /api/v1/ai/copilot/theme-copy` — Suggests brand tagline, WCAG-friendly color palette, and copy overrides.

### 4.2 RAG Course Indexing & Grounded AI Study Tutor (`apps/api/src/modules/ai/rag/`)
- **Content Extraction & Chunking (`text-chunker.ts`, `AiIndexerService`):**
  - Extracts plain text from course overview metadata, markdown articles, video/audio transcripts, assignment prompts, and document metadata into `knowledge_chunks` (`KnowledgeChunk`).
  - Automatically re-indexes on lesson create/update/delete and course publish (`CourseService`), with manual indexing and chunk count status (`POST /api/v1/ai/rag/index-course`, `GET /api/v1/ai/rag/status/:courseId`) available in `/studio/courses/[courseId]`.
- **Hybrid Retrieval & Access Enforcement (`MongoHybridVectorStore`, `AiTutorService`):**
  - Pluggable `VectorStoreAdapter` combining cosine similarity, keyword overlap, and active-lesson boost, falling back cleanly to lexical matching when no embedding key/adapter is active.
  - Strictly pre-filters queries by `{ tenant_id, course_id: { $in: allowedCourseIds } }`; `POST /api/v1/ai/tutor/ask` verifies active/completed enrollment for learners (`403 Forbidden` if unenrolled) or staff permissions for studio preview.
  - Returns grounded answers with clickable `TutorCitation[]` items rendered inside `CourseAiTutor` on `/learn/[courseSlug]`.

### 4.3 Integration Ecosystem, SCORM/xAPI & Headless Widget (`apps/api/src/modules/integration/`)
- **Outbound Webhooks (`WebhookDispatcherService`):**
  - Subscribes to `enrollment.created`, `course.completed`, and `certificate.issued`.
  - Validates URLs with `assertSafeGatewayUrl`, signs payloads with HMAC-SHA256 (`X-OpenLMS-Signature: t=...,v1=...`), logs delivery attempts (`webhook_deliveries`), and supports one-click **Ping** testing.
- **Headless API Keys (`ApiKeyService`, `ApiKeyGuard`):**
  - Issues scoped `olms_live_...` keys stored strictly as SHA-256 digests (`headless_api_keys`), guarding `GET /api/v1/public/headless/courses`, `GET /api/v1/public/headless/courses/:slug`, and `POST /api/v1/public/headless/xapi/statements` via `X-API-Key` or `Bearer` token.
- **SCORM 1.2 & xAPI (`ScormAdapter`, `XapiService`):**
  - Exports any tenant course into a standalone `.zip` SCORM 1.2 package (`GET /api/v1/integrations/scorm/export/:courseId`) containing `imsmanifest.xml`, per-lesson HTML SCO pages, and `shared/scorm-api-bridge.js`.
  - Imports SCORM `imsmanifest.xml` (`POST /api/v1/integrations/scorm/import`) into a draft OpenLMS course.
  - Persists standard xAPI statements (`POST /api/v1/integrations/xapi/statements`) and synchronizes `/completed` or `/passed` statements to `EnrollmentService.updateLessonProgress`.
- **Embeddable Course Widget:**
  - Admin configuration UI at `/studio/integrations` (`apps/web/src/app/sites/[tenant]/studio/integrations/page.tsx`) plus standalone iframe-ready card route at `/embed/course/[slug]` (`apps/web/src/app/sites/[tenant]/embed/course/[slug]/page.tsx`).

---

## 5. Verification & Test Suite

Unit tests across all packages and backend modules use Vitest (for `packages/types`, `packages/theme`, `apps/web`) and Jest (for `apps/api`):
- **Backend (`apps/api`):** 19 domain test suites covering tenant scoping, RBAC guards, auth, caching, courses, enrollments, payments + AES-256-GCM encryption + ePay adapter, certificates + notifications, AI gateway + RAG vector isolation + tutor citations, and Step 3.3 webhooks/API keys/SCORM/xAPI (`integration.service.spec.ts`).
- **Frontend & Shared Packages:** Contract validation tests (`packages/types/src/__tests__/contracts.spec.ts`), theme contrast & CSS variable tests (`packages/theme/src/__tests__/theme.spec.ts`), and web routing/SEO/color/auth utility tests (`apps/web/src/lib/__tests__/`).
