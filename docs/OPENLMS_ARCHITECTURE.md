# OpenLMS — Architecture & Product Blueprint

> **Status:** Draft for Review & Approval  
> **Target Audience:** Product Owner, Core Maintainers, Engineering Contributors  
> **Scope:** End-to-end technical architecture, white-label customization engine, data model, AI adoption plan, and phased roadmap built on the existing OpenLMS monorepo (`apps/web`, `apps/api`, `packages/*`).

---

## Decision Summary (Quick Review Table)

Review and approve these core architectural commitments before Phase 1 implementation begins:

| Decision Area | Recommended Choice | Rationale & Pragmatic Trade-off |
| :--- | :--- | :--- |
| **Application Topology** | **Modular Monolith** inside a **pnpm + Turborepo** monorepo (`apps/web` + `apps/api`) | Keeps deployment, debugging, and refactoring simple while preserving clean module boundaries; avoids premature microservices overhead. |
| **Frontend Stack** | **Next.js 15 (App Router)** + **TypeScript** + **Tailwind CSS** + **shadcn/ui (Radix UI)** | SSR/RSC performance, native subdomain/custom-domain middleware, accessible Radix primitives, and first-class CSS variable theming. |
| **Backend & Database** | **NestJS** + **MongoDB (Mongoose)** (extending existing `apps/api`) | Leverages existing modules (`auth`, `course`, `creator`, `user`, `payments`, `quiz`, `Storage`) rather than rewriting from scratch. |
| **Multi-Tenancy Model** | **Shared Database, Tenant-Scoped Collections** (`tenant_id` + `AsyncLocalStorage` + compound indexes) | Lowest operational cost and simplest schema migrations while guaranteeing strict logical isolation per tenant. |
| **Customization Engine** | **Schema-Driven `ThemeConfig` JSON → Runtime CSS Variables + Layout Blocks + Copy Dictionary** | Instant live previews and zero-redeploy tenant updates across colors, fonts, copy, page sections, emails, and certificates. |
| **Accessibility Guardrail** | **WCAG 2.1 AA** enforced via Radix UI + **Automatic Color-Contrast Validator** in theme editor | Prevents tenants from accidentally breaking readability when picking arbitrary brand colors. |
| **Payments & Monetization** | **Pluggable `PaymentGatewayAdapter`** + **Per-Tenant `PaymentConfig`** (incl. **Standard ePay Protocol**, Razorpay, Stripe, PayPal, Manual) | Lets each tenant enable/configure multiple gateways and standard hosted ePay endpoints from UI without code changes. |
| **AI Architecture** | **Provider-Agnostic `AiAdapter` + MongoDB Vector/Chunk Indexing** (opt-in per tenant) | Zero vendor lock-in (OpenAI / Anthropic / Gemini / local models); supports BYOK and strict tenant + enrollment RAG isolation. |
| **Media & File Storage** | **Pluggable `StorageAdapter`** (Local dev, S3 / Cloudflare R2, GCS) with **Signed URLs** | Builds directly on the existing `StorageAdapter` in `apps/api` to support protected video, PDFs, workbooks, and brand assets. |

---

## 1. Executive Summary & Product Vision

### 1.1 The Problem
Most open-source Learning Management Systems fall into one of two traps:
1. **Legacy Monoliths (e.g., Moodle):** Functional, but rigid to brand, heavy to host, and dated in learner UX—requiring deep theme overrides or PHP plugins to look modern.
2. **Niche Coding-Only Platforms:** Hardcoded around code sandboxes, technical terminology ("Bootcamps", "Repos"), and single-brand layouts—making them awkward for management trainers, business coaches, compliance teams, creative educators, or institutions.

### 1.2 The OpenLMS Solution
**OpenLMS** is an **open-source, multi-tenant, white-label LMS** engineered around two non-negotiable pillars:

1. **Domain-Agnostic Learning:** A course can be a leadership workshop, HR compliance onboarding, corporate finance cohort, culinary curriculum, design bootcamp, or university seminar. Content blocks, terminology, assessments, and certificates adapt to the subject—never forcing technical metaphors onto non-technical educators.
2. **Customization Without Code (Priority #1):** Every tenant can transform their academy—brand palette, light/dark modes, font pairings, UI terminology, landing page sections, course player layout, transactional emails, completion certificates, **multi-gateway payment & checkout settings**, and custom domain—through a visual Customizer Studio with instant runtime preview.

### 1.3 Why This Architecture Stands Out
- **Zero-Rebuild White-Labeling:** Themes and copy live in a versioned configuration store and compile to CSS variables and JSON layout descriptors at request time.
- **Pragmatic Foundation:** Extends the existing NestJS + MongoDB backend (`apps/api`) and Next.js App Router frontend (`apps/web`) rather than introducing fragmented services.
- **Accessible by Default:** Automated WCAG contrast checks protect every custom brand palette before it goes live.
- **AI-Ready, Not AI-Dependent:** Core LMS flows work 100% independently; AI capabilities plug cleanly into a provider-agnostic layer when enabled.

---

## 2. Target Personas & Core User Flows

### 2.1 Personas

| Persona | Scope | Primary Goals |
| :--- | :--- | :--- |
| **Platform Owner (Super Admin)** | Global (`openlms` instance) | Manage tenants, plans/quotas, custom domain verification, global feature flags, AI provider defaults, platform health. |
| **Tenant Owner / Creator / Org Admin** | Single Tenant (`acme.openlms.io`) | Customize brand/theme/domain, design curriculum, upload media, set pricing/coupons, manage instructors & cohorts, issue certificates, view analytics. |
| **Instructor / Reviewer** | Assigned Courses in Tenant | Author lessons and quizzes, review assignments/submissions, answer learner Q&A, track cohort progress. |
| **Learner (Student / Employee)** | Enrolled Courses in Tenant | Discover courses, enroll/pay, consume lessons seamlessly on any device, take quizzes, ask the AI study assistant, earn verifiable certificates. |

### 2.2 Core User Journeys

#### A. Tenant Onboarding & White-Label Launch
1. Creator registers or provisions a new tenant workspace (`slug: leadership-hub`).
2. Platform auto-provisions default `ThemeConfig`, default domain (`leadership-hub.openlms.io`), and owner `TenantMembership`.
3. Creator opens **Customizer Studio** → uploads logo, picks primary/accent colors (validated in real time for WCAG contrast), chooses fonts, overrides labels (e.g., `"Course"` → `"Program"`), configures landing page blocks, and clicks **Publish**.
4. *(Optional)* Creator connects `learn.leadershiphub.com` via CNAME → platform verifies DNS and binds SSL automatically.

#### B. Course Creation & Publishing (Any Domain)
1. Instructor creates a Course → picks domain preset/template (e.g., *Workshop*, *Self-Paced Cohort*, *Certification Track*, *Compliance Training*).
2. Builds **Modules (Chapters)** and **Lessons** using flexible content types: Video (MP4/HLS/YouTube/Vimeo embed), Rich Text/Article, Downloadable Workbook/PDF, Audio/Podcast, Quiz, or Assignment/Project.
3. Configures pricing/access (`FREE`, `PAID`, `INVITE_ONLY`, or per-module unlock), completion criteria, and certificate template.
4. Previews as a learner → toggles **Published**.

#### C. Learner Enrollment, Consumption & Certification
1. Learner visits `learn.leadershiphub.com` → sees fully branded landing page and catalog (SSR, zero FOUC).
2. Signs up via Email/Password or OAuth (Google/GitHub/SSO) scoped to that tenant.
3. Enrolls in a free course or completes checkout (Razorpay/Stripe) → `Enrollment` record created.
4. Opens the **Course Player** → watches video with captions/transcript, reads notes, completes quiz/assignment, tracks progress (`LessonProgress`).
5. Reaches 100% completion criteria → system generates a branded PDF/verifiable **Certificate** with unique verification URL/QR code.

---

## 3. High-Level System Architecture

### 3.1 Architectural Style: Modular Monolith in a Turborepo

OpenLMS uses a **Modular Monolith** split cleanly across two deployable apps (`apps/web` and `apps/api`) and shared workspace packages (`packages/*`).

```mermaid
flowchart TB
    subgraph Clients["Clients & Custom Domains"]
        Browser["Learner / Creator Browser<br/>(custom.domain.com or slug.openlms.io)"]
    end

    subgraph Edge["Frontend Layer: Next.js 15 App Router (apps/web)"]
        MW["Edge Middleware<br/>(Host → Tenant Slug Resolution)"]
        RSC["Server Components + SSR<br/>(Theme Injection & SEO Metadata)"]
        UI["UI Layer<br/>(Tailwind CSS + shadcn/ui + Customizer Studio)"]
    end

    subgraph API["Backend Modular Monolith: NestJS (apps/api)"]
        TenantCtx["Tenant & Auth Guards<br/>(AsyncLocalStorage RequestContext + RBAC)"]
        CoreModules["Domain Modules<br/>(Tenant, Theme, Auth, Course, Enrollment, Assessment, Certificate)"]
        Billing["Monetization Module<br/>(PaymentAdapter: Razorpay / Stripe)"]
        AI["AI Gateway Module<br/>(AiAdapter + RAG Indexer)"]
        Storage["Storage Module<br/>(StorageAdapter: Local / S3 / R2 / GCS)"]
    end

    subgraph Data["Data & Infrastructure"]
        Mongo[("MongoDB<br/>(Primary Store + Vector/Search Index)")]
        ObjectStore[("S3 / R2 / GCS<br/>(Media, Assets, Certificates)")]
        Cache[("Redis (Optional Phase 2)<br/>(Rate Limits, Theme Cache, Job Queue)")]
        LLM["External / Local LLMs<br/>(OpenAI / Anthropic / Gemini / Ollama)"]
    end

    Browser --> MW
    MW --> RSC
    RSC --> UI
    RSC -->|"Internal REST + Tenant Header"| TenantCtx
    UI -->|"Client API / Signed Uploads"| TenantCtx
    TenantCtx --> CoreModules
    CoreModules --> Billing
    CoreModules --> AI
    CoreModules --> Storage
    CoreModules --> Mongo
    Storage --> ObjectStore
    CoreModules -.-> Cache
    AI --> LLM
```

### 3.2 Recommended Technology Stack

| Layer | Technology | Why It Fits OpenLMS |
| :--- | :--- | :--- |
| **Monorepo** | `pnpm` Workspaces + `Turborepo` | Already configured in the repository; fast incremental builds and shared packages. |
| **Frontend** | **Next.js 15 (App Router)**, React 19, TypeScript | Server-side tenant resolution, streaming SSR, SEO metadata per tenant/course, API rewrites. |
| **UI & Styling** | **Tailwind CSS** + **shadcn/ui (Radix UI)** | Copy-paste ownership of components, CSS-variable native theming, built-in WCAG accessibility. |
| **Client State & Forms** | React Hook Form + Zod + TanStack Query (or Server Actions) | Shared Zod schemas validate both frontend forms and API payloads cleanly. |
| **Backend** | **NestJS 10** (`apps/api`), TypeScript | Existing investment; structured DI, guards, interceptors, Swagger/OpenAPI generation. |
| **Database** | **MongoDB + Mongoose 8** | Existing schemas in `apps/api`; flexible nested/JSON fields ideal for dynamic `ThemeConfig`, copy dictionaries, and block-based layouts. |
| **Object Storage** | **S3 / Cloudflare R2 / GCS / Local** (`StorageAdapter`) | Presigned direct uploads and short-lived signed playback/download URLs without proxying bytes through Node. |
| **Email & PDFs** | **React Email** (or Handlebars) + **Playwright/React-PDF** | Tenant-branded transactional emails and downloadable vector-crisp certificates. |
| **Background Jobs** | In-process async / **BullMQ + Redis** (Phase 2+) | Start simple with async handlers; introduce Redis/BullMQ when video transcoding, bulk emails, or RAG indexing scale. |

### 3.3 Avoiding Over-Engineering
- **No premature microservices:** Auth, courses, billing, theming, and AI live as decoupled NestJS modules communicating via TypeScript service interfaces and internal events (`@nestjs/event-emitter`).
- **One primary database initially:** Keep all tenant data, course schemas, theme JSON, and even initial text chunks/embeddings in MongoDB rather than adding Postgres + separate vector DB + Kafka on Day 1.
- **No custom CSS-in-JS runtime:** Pure CSS variables + Tailwind utility classes avoid runtime style recalculation and bundle bloat.

---

## 4. Multi-Tenancy & White-Label Engine

### 4.1 Domain & Tenant Resolution Strategy

Every HTTP request enters through Next.js Middleware (`apps/web/src/middleware.ts`), which inspects the `Host` header:

1. **Platform Root (`openlms.io` / `localhost:3000`):** Renders marketing site, tenant onboarding, or super-admin portal.
2. **Subdomain Tenant (`acme.openlms.io` / `acme.localhost:3000`):** Extracts `slug = acme`.
3. **Custom Domain (`learn.acme.com`):** Queries a fast cached domain-lookup endpoint (`GET /api/v1/tenants/resolve?host=learn.acme.com`) to resolve `tenantId` & `slug`.

**Routing Mechanics:**
- Middleware rewrites incoming tenant URLs internally (e.g., `/courses/leadership-101` → `/sites/[tenant]/courses/leadership-101`) while keeping the browser URL clean!
- Every backend API call carries `X-Tenant-Id` (or `X-Tenant-Host`) resolved server-side (and validated against JWT claims for authenticated routes so a user cannot spoof another tenant's header).

**Custom Domain Provisioning (Pragmatic Path):**
- Store `custom_domain`, `verification_token`, `dns_verified`, and `ssl_status` on `TenantDomain`.
- Tenant adds a `CNAME` pointing `learn.acme.com` → `cname.openlms.io` (plus a TXT verification record).
- Use a reverse proxy / edge platform with **On-Demand TLS** (e.g., **Caddy** for self-hosted deployments, or **Vercel Platforms / Cloudflare for SaaS** for managed cloud) so custom-domain SSL certificates are provisioned automatically without manual ops.

### 4.2 Tenant Data Isolation Strategy

We recommend **Shared Database + Logical Tenant Scoping (`tenant_id` on every tenant-owned collection)**:
- **Why:** Running separate MongoDB databases per tenant creates connection-pool exhaustion and migration pain at 500+ tenants; shared collections with strict scoping scale effortlessly to thousands of tenants.
- **Hard Guardrails Against Data Leaks:**
  1. **Context Propagation:** Enhance the existing `RequestContext` (`AsyncLocalStorage` in `apps/api/src/modules/common/context/requestContext.ts`) to store `tenantId`, `userId`, and `membershipRole` per request.
  2. **Tenant Guard & Middleware:** A global `TenantResolutionMiddleware` + `TenantGuard` ensures every tenant-scoped route resolves a valid active `Tenant` before hitting controllers.
  3. **Mongoose Tenant Scoping Plugin:** Apply a shared Mongoose plugin across tenant-owned schemas (`Course`, `Chapter`, `Enrollment`, `Order`, `Certificate`, `ThemeConfig`, etc.) that:
     - Requires `tenant_id` (indexed) on every document.
     - Automatically injects `{ tenant_id }` into `find`, `findOne`, `countDocuments`, `updateOne`, and `deleteOne` filters when `RequestContext` has a `tenantId` (throwing an explicit error if a tenant-scoped query runs without a `tenantId` unless explicitly marked `.setOptions({ bypassTenantCheck: true })` for Super Admin operations).
  4. **Compound Indexes:** Prefix all unique and query indexes with `tenant_id` (e.g., `{ tenant_id: 1, slug: 1 }` unique, `{ tenant_id: 1, email: 1 }` unique on `TenantMembership`).

### 4.3 Multi-Tenant Role-Based Access Control (RBAC)

Currently, `apps/api` stores global `roles` (`USER`, `CREATOR`, `REVIEWER`) on `UserSchema`. In a multi-tenant LMS, **a user can be a Learner in Tenant A and an Instructor/Owner in Tenant B**.

**Recommended Model:** Separate **Global Identity (`User`)** from **Tenant Membership (`TenantMembership`)**:

| Scope | Roles | Key Permissions |
| :--- | :--- | :--- |
| **Platform** | `SUPER_ADMIN` | Manage all tenants, domains, billing plans, platform settings. |
| **Tenant** | `TENANT_OWNER` | Full control: branding/theme, domain, billing/payouts, team invites, all courses. |
| **Tenant** | `TENANT_ADMIN` | Manage courses, users, enrollments, theme, analytics (cannot delete tenant or change payouts). |
| **Tenant** | `INSTRUCTOR` | Create/edit own courses, grade assignments, manage Q&A, view course analytics. |
| **Tenant** | `REVIEWER` | Review/approve draft courses and submissions before publishing. |
| **Tenant** | `LEARNER` | Browse catalog, enroll, consume lessons, submit quizzes/assignments, download certificates. |

> **Identity Decision:** Support **tenant-scoped user accounts by default** (with optional global SSO/account linking) so learners signing up on `acme.com` don't get confused seeing courses from another customer's academy.

---

## 5. Deep-Dive: The "Customize Everything" Engine

This is OpenLMS's defining feature. The goal is **100% no-code customization** with **zero runtime CSS-in-JS penalty** and **zero flash of unstyled content (FOUC)**.

### 5.1 Architecture Overview: Five Layers of Customization

```mermaid
flowchart LR
    Config["Tenant ThemeConfig & PaymentConfig<br/>(Published JSON in MongoDB)"] --> SSR["Next.js Root Layout SSR"]
    Config --> Studio["Customizer Studio<br/>(Draft Preview + Contrast Checker + Gateway Setup)"]
    SSR --> Tokens["1. CSS Variables<br/>(Colors, Fonts, Radius, Spacing)"]
    SSR --> Layout["2. Layout & Block Schema<br/>(Landing, Catalog, Player)"]
    SSR --> Copy["3. Copy & Locale Dictionary<br/>(Labels, Buttons, Navigation)"]
    Config --> Comms["4. Branded Outputs<br/>(Emails + PDF Certificates)"]
    Config --> Pay["5. Payment & Checkout Engine<br/>(Multi-Gateway Routing + Checkout UI)"]
```

### 5.2 Layer 1 — Design Tokens: Tailwind CSS + shadcn/ui Mapping

**shadcn/ui** is built on CSS custom properties (`hsl(...)` or `oklch(...)` values referenced inside `tailwind.config.ts`). This lets OpenLMS re-skin every button, card, dialog, input, badge, sidebar, and table dynamically per tenant at runtime.

#### Core Token Mapping Table

| `ThemeConfig` JSON Path | CSS Variable Injected | Tailwind / shadcn/ui Consumer | Example Tenant Value |
| :--- | :--- | :--- | :--- |
| `colors.light.background` | `--background` | `bg-background` | `0 0% 100%` |
| `colors.light.foreground` | `--foreground` | `text-foreground` | `222 47% 11%` |
| `colors.light.primary` | `--primary` | `bg-primary`, `text-primary`, buttons | `221 83% 53%` |
| `colors.light.primaryForeground` | `--primary-foreground` | Text inside primary buttons | `210 40% 98%` |
| `colors.light.secondary` | `--secondary` | Secondary pills/buttons | `210 40% 96%` |
| `colors.light.accent` | `--accent` | Hover states, highlights | `210 40% 94%` |
| `colors.light.muted` | `--muted` / `--muted-foreground` | Subtle surfaces & helper text | `215 16% 47%` |
| `colors.light.card` | `--card` / `--card-foreground` | Course cards, panels | `0 0% 100%` |
| `colors.light.border` | `--border` / `--input` / `--ring` | Borders, inputs, focus rings | `214 32% 91%` |
| `colors.light.destructive` | `--destructive` | Error/delete states | `0 84% 60%` |
| `colors.dark.*` | Same variables under `.dark { ... }` | Dark mode parity | Tenant dark palette |
| `typography.headingFont` | `--font-heading` | `font-heading` (`h1`–`h4`) | `'Plus Jakarta Sans'` |
| `typography.bodyFont` | `--font-sans` | `font-sans` (body text) | `'Inter'` |
| `typography.scale` | `--font-scale` | Base typography scale (`compact` / `default` / `comfortable`) | `1` |
| `shape.radius` | `--radius` | `rounded-lg`, `rounded-md`, `rounded-sm` | `0.75rem` |
| `shape.density` | `--spacing-unit` | Card padding & player spacing | `comfortable` |
| `components.buttonStyle` | `data-btn-variant` | `rounded` / `pill` / `sharp` | `pill` |
| `components.cardStyle` | `data-card-variant` | `elevated` / `bordered` / `flat` | `bordered` |

#### Zero-FOUC Runtime Injection Flow
1. On every SSR request in `apps/web/src/app/sites/[tenant]/layout.tsx`, fetch the tenant's cached **published** `ThemeConfig` (cached via Next.js `unstable_cache` / Redis with `revalidateTag('theme:' + tenantId)`).
2. Convert `ThemeConfig` into a safe, sanitized inline `<style id="openlms-theme">` block (`:root { ... } .dark { ... }`) + Google Fonts / `next/font` stylesheet link from an **allowlisted font catalog** (preventing arbitrary external CSS injection).
3. Support tenant **theme mode policy**: `light_only`, `dark_only`, or `user_toggle` (default `light` or `dark`).
4. **Live Customizer Preview:** When editing a *draft* theme in the Customizer Studio, the studio iframe receives live CSS variable updates via `window.postMessage` (updating `document.documentElement.style.setProperty(...)` in <1ms) before saving or publishing!

### 5.3 Layer 2 — Schema-Driven Layout & Page Builder

Instead of hardcoding one homepage or one course player layout, OpenLMS renders **typed JSON section blocks** mapped to modular React components (`apps/web/src/components/blocks/`):

1. **Landing Page Builder (`pages.home.sections[]`):**
   - Ordered array of blocks: `HeroSection`, `CategoryGrid`, `FeaturedCourses`, `ValueProps`, `InstructorSpotlight`, `Testimonials`, `PricingTable`, `FAQAccordion`, `CTABanner`, `CustomRichText`.
   - Each block stores `id`, `visible: boolean`, `variant` (e.g., `hero-centered` vs `hero-split-media`), `props` (content, image URLs, CTA links), and optional `backgroundStyle` (`surface` | `muted` | `primary-tint`).
2. **Navigation & Chrome (`navigation`):**
   - Custom header links, logo placement (`left` | `center`), CTA button toggle, announcement banner, and customizable multi-column footer with social links and legal links.
3. **Catalog & Course Card Appearance (`catalog`):**
   - Grid vs list default, visible metadata toggles (`showPrice`, `showDuration`, `showInstructor`, `showEnrollmentCount`, `showTags`).
4. **Course Player Appearance (`player`):**
   - Sidebar position (`left` | `right`), collapsible syllabus behavior, layout mode (`focus` | `classic`), progress indicator style (`bar` | `ring` | `steps`), show/hide tabs (`Overview`, `Resources`, `Q&A`, `AI Tutor`, `Notes`).

### 5.4 Layer 3 — Text, Labels & Copy Overrides

Every user-facing label in OpenLMS passes through a lightweight `useTenantCopy()` / `getTenantCopy()` resolver:

```json
{
  "locale": "en",
  "overrides": {
    "course.singular": "Program",
    "course.plural": "Programs",
    "chapter.singular": "Module",
    "chapter.plural": "Modules",
    "lesson.singular": "Session",
    "cta.enroll": "Join Cohort",
    "catalog.empty": "No programs are open for enrollment right now.",
    "certificate.title": "Certificate of Executive Completion"
  }
}
```

- Resolves `tenantOverrides[key] ?? defaultLocaleStrings[locale][key]`.
- Allows corporate L&D teams to say *"Compliance Training"* and *"Employees"*, executive coaches to say *"Mastermind"* and *"Members"*, and schools to say *"Courses"* and *"Students"*—without touching code.

### 5.5 Layer 4 — Branded Emails & Certificates

- **Emails:** Transactional templates (Welcome, Verification, Enrollment Receipt, Password Reset, Certificate Earned) use **React Email** templates fed by tenant `branding` (`logoUrl`, `primaryColor`, `footerText`, `replyToEmail`, custom subject/body overrides).
- **Certificates:** Stored as a declarative `CertificateTemplate` JSON (orientation, background border/watermark SVG, tenant logo, dynamic placeholders `{{learnerName}}`, `{{courseTitle}}`, `{{completionDate}}`, `{{credentialId}}`, instructor signature image, and QR verification badge). Rendered via server-side HTML/SVG-to-PDF and archived in object storage for instant re-download and public `/verify/[credentialId]` verification.

### 5.6 Layer 5 — Multi-Gateway Payment & Checkout Customization

Because OpenLMS is an open-source LMS used globally across individual creators, coaching institutes, and B2B organizations, **payment infrastructure cannot be hardcoded to a single provider**. Tenants must be able to configure **one or multiple payment gateways** simultaneously through the admin UI without modifying code.

#### 1. Schema-Driven Payment Gateway Adapters (`PaymentGatewayAdapter`)
Every payment provider implements a uniform backend contract in `apps/api/src/modules/payment/`:

```typescript
export interface PaymentGatewayAdapter {
  readonly providerId: 'epay' | 'razorpay' | 'stripe' | 'paypal' | 'manual' | string;
  readonly displayName: string;
  readonly supportedCurrencies: string[];
  readonly credentialSchema: ZodSchema; // Drives no-code UI form generation!
  createCheckout(input: CheckoutInput): Promise<CheckoutSessionResult>;
  verifyPayment(payload: VerifyPaymentInput): Promise<PaymentVerificationResult>;
  parseWebhook(rawBody: Buffer, headers: Record<string, string>, secret: string): Promise<NormalizedWebhookEvent>;
  queryStatus?(orderId: string, config: Record<string, unknown>): Promise<PaymentVerificationResult>;
  refund(input: RefundInput): Promise<RefundResult>;
  testCredentials(config: Record<string, unknown>): Promise<{ ok: boolean; message?: string }>;
}
```

- **Built-In Adapters:**
  - **ePay / Standard ePay Protocol (`epay`):** First-class support for the standard **ePay hosted payment gateway protocol** (hosted redirect / signed form POST + server-to-server callback/IPN + transaction status inquiry):
    - **Configurable Protocol Fields (No-Code):** `merchantId` (MID / Client ID), `secretKey`, `checkoutUrl` (sandbox & live), `statusQueryUrl` (optional), `signatureAlgorithm` (`HMAC-SHA256` | `HMAC-SHA512` | `SHA-256` | `SHA-1`), `encoding` (`hex` | `base64`), and custom field/status mapping for bank or regional ePay providers.
    - **Protocol Flow:** Generates canonical signed checkout payloads (`orderId`, `amount`, `currency`, `returnUrl`, `cancelUrl`, `callbackUrl`, `timestamp`), validates server-to-server callback signatures using `crypto.timingSafeEqual`, verifies amount/currency integrity, and returns protocol-compliant acknowledgment responses (`OK` / `ERR` or JSON ack).
  - **Razorpay** (extending existing `apps/api/src/modules/payments/`): UPI, NetBanking, Indian cards, wallets.
  - **Stripe** (Checkout Sessions / PaymentIntents + Stripe Connect option for platform marketplace splits): Global cards, Apple Pay, Google Pay, SEPA.
  - **PayPal**: Global wallet checkout.
  - **Manual / Offline / B2B Invoice:** Bank transfer instructions, purchase order (PO) numbers, and admin "Approve & Enroll" workflow—critical for corporate L&D and coaching cohorts.
- **Open-Source Extensibility:** Any regional ePay-compatible bank gateway works out of the box via the configurable `epay` protocol adapter, and proprietary SDK gateways (e.g., Cashfree, PhonePe, Paystack, Mollie, MercadoPago, LemonSqueezy) can be added as plug-in adapters; because each adapter exposes a `credentialSchema`, the Customizer UI generates the configuration form automatically.

#### 2. Per-Tenant Gateway Configuration & Routing Rules
Each tenant stores a `PaymentGatewayConfig` document supporting **multiple active gateways at once**:
- **Sandbox vs. Live Mode:** Store separate encrypted `test` and `live` credential sets per gateway with a one-click mode toggle and a **"Test Gateway Connection"** health check.
- **Routing Strategy (`routingMode`):**
  - `learner_choice`: Checkout displays all enabled gateways (e.g., *"Pay with UPI / Razorpay"*, *"Pay with International Card / Stripe"*, *"Request Corporate Invoice"*).
  - `currency_route`: Automatically selects the optimal gateway by currency or country (e.g., `INR` → Razorpay, `USD` / `EUR` / `GBP` → Stripe).
  - `priority_fallback`: Picks the primary active gateway and falls back if disabled or unsupported for the course currency.
- **Platform vs. BYOG Mode:** Supports both **Bring Your Own Gateway (BYOG)** (0% platform commission—tenant collects directly in self-hosted or SaaS Pro setups) and **Platform-Managed Split** (platform keys + automated fee split via Stripe Connect / Razorpay Route).

#### 3. Customizable Checkout Experience
- **Branded Checkout UI:** Inherits tenant `ThemeConfig` tokens (logo, colors, typography, button styles) and copy overrides (`"Complete Enrollment"`, `"Billing Details"`, custom refund-policy disclaimer).
- **Configurable Checkout Fields:** Tenant toggles optional fields per checkout: billing address, Company/Organization name, Tax ID (`GSTIN` / `VAT` / `EIN`), and custom legal/consent checkboxes.
- **Flexible Pricing & Monetization Rules:** Multi-currency course price overrides (`{ INR: 2999, USD: 49 }`), coupon/promo codes, cohort seat bundles, and optional manual tax/GST rate configuration.

### 5.7 Draft, Preview & Publish Lifecycle
- `ThemeConfig` maintains `status: 'draft' | 'published'` and `version: number` (keeping the last N published snapshots for **one-click rollback**).
- `PaymentGatewayConfig` supports `test` / `live` environment isolation so creators can run end-to-end test checkouts safely before switching to live payments.
- Safe escape hatch: Advanced users can optionally add a constrained **Custom CSS** snippet only if sanitized and scoped, while 99% of needs are met by tokens + blocks + copy.

---

## 6. Core Feature Modules & Data Model

### 6.1 Mapping Existing `apps/api` Modules to the Target Architecture

| Existing Module (`apps/api/src/modules`) | Current State | Target Evolution |
| :--- | :--- | :--- |
| `auth` & `user` | Local + Google/GitHub OAuth, JWT, global `roles` | Add `TenantMembership` role lookup, tenant-scoped JWT claims (`tid`, `role`), and SSO extensibility. |
| `creator` | Has `custom_domain`, `account_type`, `display_name` | Promote/refactor into first-class **`Tenant`** + **`TenantDomain`** + **`ThemeConfig`** modules. |
| `course` | `Course`, `Chapter`, `Video`, `Notes`, `Assignment`, `Podcast`, `QNA`, `Review` | Scope with `tenant_id`, generalize into domain-agnostic **`Lesson`** types (`video`, `article`, `document`, `quiz`, `assignment`, `live`, `audio`), add `slug` & `category`. |
| `quiz` / `project` / `preparation` | Standalone quiz, project, and practice schemas | Unify under **`Assessment`** / **`Lesson`** attachments so any course domain can embed quizzes, case studies, or assignments. |
| `payments` | Razorpay + Wallet + Order | Refactor into **Multi-Gateway `PaymentAdapter` Registry** (**ePay Standard Protocol**, Razorpay, Stripe, PayPal, Manual/Invoice, Coupons) with per-tenant encrypted `PaymentGatewayConfig` and routing rules. |
| `common/service/Storage` | `Local`, `S3` (presigned URLs), `GCP` | Complete S3/R2 signed GET/PUT URLs + tenant-prefixed key paths (`tenants/{tenantId}/...`). |
| `common/context` | `RequestContext` (`AsyncLocalStorage`) | Carry `tenantId` & `actor` across every request for automatic query isolation & audit logs. |

### 6.2 Core Entity-Relationship Diagram

```mermaid
erDiagram
    TENANT ||--o{ TENANT_DOMAIN : "has"
    TENANT ||--o{ THEME_CONFIG : "owns versions"
    TENANT ||--o{ PAYMENT_GATEWAY_CONFIG : "configures"
    TENANT ||--o{ TENANT_MEMBERSHIP : "has members"
    USER ||--o{ TENANT_MEMBERSHIP : "belongs to"
    TENANT ||--o{ COURSE : "publishes"
    COURSE ||--o{ MODULE : "contains"
    MODULE ||--o{ LESSON : "contains"
    COURSE ||--o{ ENROLLMENT : "receives"
    USER ||--o{ ENROLLMENT : "enrolls in"
    ENROLLMENT ||--o{ LESSON_PROGRESS : "tracks"
    ENROLLMENT ||--o| CERTIFICATE : "earns"
    TENANT ||--o{ ORDER : "processes"
    USER ||--o{ ORDER : "places"
    COURSE ||--o{ ORDER : "purchased via"
```

### 6.3 High-Level Data Model (MongoDB / Mongoose)

#### 1. `tenants` & `tenant_domains`
- **`Tenant`**: `_id`, `name`, `slug` (unique, URL-safe), `owner_user_id`, `account_type` (`individual | organization`), `plan` (`free | pro | enterprise`), `status` (`active | suspended | trial`), `default_locale`, `supported_locales[]`, `settings` (`allowSelfSignup`, `enableAi`, `paymentProvider`), `active_theme_id`, `createdAt`, `updatedAt`.
- **`TenantDomain`**: `_id`, `tenant_id` (indexed), `host` (unique, lowercase, e.g., `learn.acme.com`), `type` (`subdomain | custom`), `is_primary`, `verification_token`, `dns_verified`, `ssl_status` (`pending | active | failed`).

#### 2. `theme_configs`
- **`ThemeConfig`**: `_id`, `tenant_id` (indexed), `version` (number), `status` (`draft | published | archived`), `branding` (`logoLightUrl`, `logoDarkUrl`, `faviconUrl`, `brandName`), `mode` (`light | dark | system`), `allowModeToggle` (boolean), `colors` (`{ light: TokenSet, dark: TokenSet }`), `typography` (`headingFont`, `bodyFont`, `scale`), `shape` (`radius`, `density`), `components` (`buttonVariant`, `cardVariant`, `headerVariant`), `navigation` (`headerLinks[]`, `footerColumns[]`, `announcementBar`), `pages` (`home: Block[]`, `catalog: CatalogConfig`, `player: PlayerConfig`), `copy` (`Record<string, Record<string, string>>`), `email_theme`, `certificate_template`, `publishedAt`, `publishedBy`.

#### 3. `users` & `tenant_memberships`
- **`User`**: `_id`, `email` (unique), `password_hash` (optional for OAuth), `first_name`, `last_name`, `avatar_url`, `auth_providers[]`, `is_super_admin`, `status`.
- **`TenantMembership`**: `_id`, `tenant_id`, `user_id` (unique compound `{ tenant_id, user_id }`), `roles[]` (`TENANT_OWNER | TENANT_ADMIN | INSTRUCTOR | REVIEWER | LEARNER`), `status` (`active | invited | suspended`), `profile` (`bio`, `headline`, `customFields`), `joinedAt`.

#### 4. `courses`, `modules`, & `lessons`
- **`Course`**: `_id`, `tenant_id`, `slug` (unique per `tenant_id`), `title`, `subtitle`, `description`, `category`, `tags[]`, `level`, `language`, `instructor_ids[]`, `thumbnail_url`, `promo_video_url`, `access_type` (`free | paid | invite_only`), `price`, `currency`, `status` (`draft | in_review | published | archived`), `completion_rule` (`all_lessons | percentage | passed_assessments`), `certificate_enabled`, `certificate_template_override`, `total_enrollments`, `total_lessons`.
- **`Module` (Chapter)**: `_id`, `tenant_id`, `course_id`, `title`, `description`, `sequence`, `status` (`unlocked | locked | drip_scheduled | upcoming`), `drip_days`, `is_free_preview`.
- **`Lesson`**: `_id`, `tenant_id`, `course_id`, `module_id`, `title`, `sequence`, `type` (`video | article | document | quiz | assignment | audio | live`), `duration_seconds`, `is_preview`, `is_mandatory`, `content` (type-specific payload: `videoAssetKey`/`streamUrl`/`captions[]`/`transcript`, `richTextMarkdown`, `attachmentAssetKeys[]`, `quizId`, `assignmentPrompt`), `resources[]` (downloadables & external links).
  - *Why separate `Lesson` collection instead of deeply nested subdocuments?* MongoDB has a 16MB document limit, and separating `Lesson` makes progress tracking, RAG chunking, search, and partial updates dramatically cleaner and faster.

#### 5. `enrollments`, `lesson_progress`, `certificates`, `payment_gateway_configs`, & `orders`
- **`Enrollment`**: `_id`, `tenant_id`, `course_id`, `user_id` (unique compound `{ tenant_id, course_id, user_id }`), `status` (`active | completed | revoked | expired`), `order_id`, `progress_percent`, `completed_lessons_count`, `enrolledAt`, `completedAt`, `lastAccessedAt`.
- **`LessonProgress`**: `_id`, `tenant_id`, `enrollment_id`, `user_id`, `course_id`, `lesson_id`, `status` (`not_started | in_progress | completed`), `watch_position_seconds`, `quiz_score`, `assignment_submission_url`, `completedAt`.
- **`Certificate`**: `_id`, `tenant_id`, `course_id`, `user_id`, `enrollment_id`, `credential_id` (unique public code), `recipient_name`, `course_title`, `issued_at`, `pdf_asset_key`, `template_snapshot`.
- **`PaymentGatewayConfig`**: `_id`, `tenant_id` (indexed), `routing_mode` (`learner_choice | currency_route | priority_fallback`), `default_currency`, `checkout_settings` (`collectBillingAddress`, `collectTaxId`, `customConsentText`, `invoicePrefix`, `taxRatePercent`), `gateways[]` (`{ provider: 'epay' | 'razorpay' | 'stripe' | 'paypal' | 'manual', enabled, mode: 'test' | 'live', priority, supportedCurrencies[], protocolConfig?: { checkoutUrlTest, checkoutUrlLive, statusQueryUrl, signatureAlgorithm, encoding, fieldMapping }, encryptedCredentialsTest, encryptedCredentialsLive, webhookSecretEncrypted, displayLabel }`), `updatedAt`.
- **`Order`**: `_id`, `tenant_id`, `user_id`, `course_id`, `provider` (`epay | razorpay | stripe | paypal | manual`), `environment` (`test | live`), `provider_order_id`, `provider_payment_id`, `idempotency_key` (unique per `{ tenant_id, provider, provider_event_id }`), `amount`, `tax_amount`, `currency`, `status` (`created | pending_approval | paid | failed | refunded`), `coupon_code`, `billing_details`, `metadata`.

---

## 7. AI Adoptability Blueprint

OpenLMS treats AI as an **extensible capability layer**, never a hard dependency. Tenants can disable AI completely, use platform-managed credits, or supply their own API keys (**BYOK**).

### 7.1 Provider-Agnostic AI Gateway

Define a clean interface inside `apps/api/src/modules/ai/`:

```typescript
export interface AiProviderAdapter {
  readonly providerId: 'openai' | 'anthropic' | 'gemini' | 'openai-compatible';
  generateText(req: AiTextRequest): Promise<AiTextResponse>;
  streamText(req: AiTextRequest): AsyncIterable<string>;
  generateStructured<T>(req: AiStructuredRequest<T>): Promise<T>; // Zod-validated JSON
  embedTexts(texts: string[]): Promise<number[][]>;
}
```

- **Why this works:** Using structured JSON outputs (validated via Zod) and a unified adapter means switching from Gemini to OpenAI, Anthropic, or a self-hosted Ollama/vLLM endpoint requires changing configuration—zero business logic rewrites.
- **Tenant Governance:** Every AI invocation runs through an `AiQuotaService` that checks `tenant.settings.aiEnabled`, resolves tenant BYOK (encrypted at rest) or platform key, logs token usage per `tenant_id`, and enforces rate limits.

### 7.2 RAG & Course Content Indexing Strategy

To power accurate, hallucination-resistant study assistants and quiz generators grounded in the creator's actual material:

1. **Indexing Pipeline (Triggered on Lesson Publish/Update):**
   - Extract text from rich-text lessons, PDFs/workbooks, and video transcripts/captions.
   - Split into overlapping semantic chunks (`~500–800 tokens`) tagged with metadata: `{ tenant_id, course_id, module_id, lesson_id, lesson_title, source_type }`.
   - Generate embeddings via `AiProviderAdapter.embedTexts()` and store in a `knowledge_chunks` collection.
   - **Pragmatic Vector Search:** Use **MongoDB Atlas Vector Search** (or behind a `VectorStoreAdapter` so local dev / self-hosted MongoDB can fall back to text search or plug in `Qdrant`/`pgvector` without touching application code).
2. **Retrieval Security (Zero Cross-Tenant or Unenrolled Leakage):**
   - **Hard pre-filter:** Every vector/keyword query **must** enforce `{ tenant_id: currentTenantId, course_id: { $in: userEnrolledCourseIds } }`.
   - Responses include clickable citations linking directly back to the exact `lesson_id` and timestamp.

### 7.3 Phased AI Features

| Phase | Persona | Capability | Concrete Value |
| :--- | :--- | :--- | :--- |
| **Phase 3A** | **Creator** | **AI Course & Curriculum Builder** | Input topic, audience, and domain (e.g., *"Hospitality Management for Team Leads"*) → generates structured modules, learning objectives, and lesson outlines. |
| **Phase 3A** | **Creator** | **Auto-Quiz & Summary Generator** | Reads lesson text/transcripts → generates multiple-choice/short-answer quizzes with explanations and key takeaways. |
| **Phase 3B** | **Learner** | **Course-Grounded AI Study Tutor** | Sidebar chat inside the Course Player answering questions strictly from enrolled course materials with citations. |
| **Phase 3B** | **Creator** | **Theme & Copy Assistant** | Suggests accessible brand palettes from a logo/industry description and tailors UI copy to the niche. |
| **Phase 3C** | **Instructor / Org** | **Transcription & Grading Copilot** | Auto-transcribes uploaded videos for accessibility + drafts constructive feedback on learner assignments against rubrics. |

---

## 8. Accessibility, Security & Performance Standards

### 8.1 Accessibility (WCAG 2.1 AA)

| Area | Standard / Guardrail | Implementation Mechanism |
| :--- | :--- | :--- |
| **UI Primitives** | Full keyboard navigation, focus trapping, ARIA attributes | Mandatory use of **shadcn/ui (Radix UI)** primitives across modals, dropdowns, tabs, accordions, and toasts. |
| **Automatic Contrast Validation** | **WCAG AA:** `>= 4.5:1` normal text, `>= 3.0:1` large text & UI borders | Built-in contrast utility runs live in Customizer Studio and in API DTO validation (`ThemeContrastValidator`). Calculates relative luminance for every paired token (`background/foreground`, `primary/primaryForeground`, `card/cardForeground`, `accent/accentForeground`, `muted/mutedForeground`). Offers **one-click "Auto-Fix Contrast"** (auto-selects accessible foreground or adjusts lightness in HSL/OKLCH) and blocks publishing failing text pairs. |
| **Course Media** | Accessible media for hearing/vision-impaired learners | Require/encourage VTT captions and searchable transcripts on video lessons; keyboard-accessible player controls; `alt` text fields enforced on course thumbnails & lesson images. |
| **Motion & Typography** | Readable scales & reduced motion | Respect `@media (prefers-reduced-motion: reduce)` globally; enforce minimum `14px` body size in theme validator. |

### 8.2 Security Checklist

- **Authentication & Sessions:** Short-lived JWT access tokens + rotating `HttpOnly`, `Secure`, `SameSite=Lax` refresh cookies (cookie domain scoped properly for subdomains vs custom domains). Support password hashing via `bcrypt` (already installed) + OAuth2 (Google/GitHub) + future SAML/OIDC for enterprise tenants.
- **Tenant Isolation:** Every query scoped via `RequestContext` + Mongoose plugin; cross-tenant ID enumeration returns `404 Not Found` (not `403`, avoiding existence leaks).
- **XSS & Injection Prevention:**
  - Never inject raw unvalidated user HTML/CSS.
  - Theme CSS variables are serialized from a strict schema (validated hex/HSL regex + allowlisted font names)—no arbitrary CSS strings in `:root`.
  - Rich-text lesson HTML/Markdown sanitized via `DOMPurify` / `rehype-sanitize` before rendering.
- **Protected Media Delivery:** Course videos, paid PDFs, and certificates are stored in private buckets; `StorageAdapter` issues short-lived **signed URLs** (or signed HLS cookies) **only after** verifying active `Enrollment` or instructor permission.
- **Payment Security & Secret Management:**
  - Encrypt tenant gateway API secrets (**ePay**, `Stripe`, `Razorpay`, `PayPal`) and AI BYOK keys at rest using `AES-256-GCM` envelope encryption; return only masked suffixes (`••••4242`) to admin APIs.
  - Validate outbound ePay `checkoutUrl` / `statusQueryUrl` against HTTPS-only SSRF guardrails (allowing localhost only in non-production environments).
  - Route webhooks & ePay callbacks through tenant-scoped endpoints (`/api/v1/webhooks/payments/:tenantId/:provider`) using constant-time signature/checksum verification (`crypto.timingSafeEqual`) against that tenant's configured secret, verify `amount` + `currency` match the `Order`, and enforce idempotency keys (`provider_event_id`) so duplicate retries never double-enroll.
  - Never trust client-side checkout return URLs alone to unlock courses (always verify via server-side callback/webhook or gateway `queryStatus`).

### 8.3 Performance & SEO Strategy

- **Zero-FOUC Theme Caching:** Cache compiled CSS variable strings + public tenant metadata in Next.js `unstable_cache` (or Redis) keyed by `host`/`tenantId`, invalidated immediately on theme publish via `revalidateTag`.
- **SSR & Dynamic SEO:** Implement `generateMetadata()` per tenant landing page and public course page (tenant favicon, brand title, OpenGraph card, JSON-LD `Course` structured data, canonical custom domain URL, per-tenant `sitemap.xml` & `robots.txt`).
- **Database Optimization:** Lean `.lean()` queries on public catalog/read paths, field projections (already started in `CourseSchema`), and compound indexes beginning with `tenant_id`.
- **Media Optimization:** Use `next/image` with remote domain patterns, WebP image conversion via `sharp` (already in `apps/api`), and adaptive HLS streaming for longer video lessons.

---

## 9. Recommended Folder Structure

Building cleanly on our current monorepo layout:

```text
OpenLMS/
├── apps/
│   ├── web/                                  # Next.js 15 App Router (Frontend)
│   │   ├── src/
│   │   │   ├── middleware.ts                 # Hostname → Tenant slug resolution & rewrites
│   │   │   ├── app/
│   │   │   │   ├── (platform)/               # Root domain: marketing, tenant signup, super-admin
│   │   │   │   ├── sites/[tenant]/           # White-label tenant experience
│   │   │   │   │   ├── layout.tsx            # SSR theme CSS-var injection + font loader + copy provider
│   │   │   │   │   ├── page.tsx              # Schema-driven tenant landing page
│   │   │   │   │   ├── courses/              # Branded catalog & course detail pages
│   │   │   │   │   ├── learn/[courseSlug]/   # Course player (video, notes, quiz, AI tutor)
│   │   │   │   │   ├── dashboard/            # Learner & Instructor dashboards
│   │   │   │   │   └── studio/               # No-code Customizer Studio (Theme, Layout, Copy, Payments, Domain)
│   │   │   │   └── verify/[credentialId]/    # Public certificate verification page
│   │   │   ├── components/
│   │   │   │   ├── ui/                       # shadcn/ui primitives (Radix-based)
│   │   │   │   ├── blocks/                   # Landing page & layout building blocks
│   │   │   │   ├── player/                   # Modular lesson renderers (Video, Article, Quiz, PDF)
│   │   │   │   └── studio/                   # Color picker + live WCAG contrast checker + preview frame
│   │   │   └── lib/
│   │   │       ├── theme/                    # ThemeConfig → CSS vars serializer & contrast math
│   │   │       ├── copy/                     # Tenant copy dictionary resolver
│   │   │       └── api/                      # Typed API client & server fetchers
│   │   └── next.config.ts
│   │
│   └── api/                                  # NestJS Modular Monolith (Backend)
│       └── src/
│           ├── db/                           # Mongoose connection + tenant-scoping plugin
│           ├── modules/
│           │   ├── tenant/                   # Tenant CRUD, custom domains, DNS verification
│           │   ├── theme/                    # Draft/published ThemeConfig, contrast validation, presets
│           │   ├── auth/                     # JWT, OAuth, tenant-scoped sessions
│           │   ├── membership/               # TenantMembership & multi-tenant RBAC guards
│           │   ├── course/                   # Courses, Modules, Lessons, Resources
│           │   ├── enrollment/               # Enrollments, LessonProgress, completion rules
│           │   ├── assessment/               # Quizzes, Assignments, Reviews, Q&A
│           │   ├── certificate/              # Certificate templates, PDF generation, verification
│           │   ├── payment/                  # PaymentGatewayRegistry, Adapters (ePay/Razorpay/Stripe/PayPal/Manual), Webhooks, Coupons
│           │   ├── notification/             # Branded transactional emails
│           │   ├── ai/                       # AiProviderAdapter, RAG chunker/indexer, AI endpoints
│           │   └── common/                   # RequestContext, RBAC, StorageAdapter, Pipes, Filters
│           └── main.ts
│
├── packages/
│   ├── types/                                # @openlms/types (Shared DTOs, Enums, ThemeConfig, Block schemas)
│   ├── theme/                                # @openlms/theme (Pure TS contrast validator, token defaults, CSS compiler)
│   └── tsconfig/                             # @openlms/tsconfig (Shared TS configs)
│
├── docs/
│   └── OPENLMS_ARCHITECTURE.md               # This blueprint
├── package.json
├── pnpm-workspace.yaml
└── turbo.json
```

---

## 10. Phased Implementation Roadmap

### Phase 1: Multi-Tenant Foundation & Core LMS MVP
**Goal:** A creator can spin up an isolated tenant on a subdomain, publish a domain-agnostic course with mixed lessons, and learners can enroll and complete it.

- [ ] **Shared Contracts (`packages/types`, `packages/theme`):** Finalize `Tenant`, `TenantMembership`, `ThemeConfig`, `Course`, `Module`, `Lesson`, and `Enrollment` schemas + Zod validators.
- [ ] **Multi-Tenancy Core (`apps/api`):**
  - Implement `Tenant` & `TenantDomain` modules (replacing/migrating prototype fields from `Creator`).
  - Upgrade `RequestContext` + Mongoose tenant-scoping plugin + compound indexes.
  - Refactor `User` + `TenantMembership` + multi-tenant RBAC guards.
- [ ] **Domain-Agnostic Course Engine (`apps/api`):**
  - Separate `Module` and `Lesson` collections supporting `video`, `article`, `document`, and `quiz` types.
  - Implement `Enrollment` & `LessonProgress` tracking + presigned upload/download URLs in `StorageAdapter`.
- [ ] **Next.js Multi-Tenant Shell (`apps/web`):**
  - Set up `middleware.ts` subdomain/domain routing + `sites/[tenant]` dynamic layout.
  - Install **shadcn/ui** base components + CSS variable theme injector.
  - Build core MVP pages: Tenant Catalog, Course Detail, Auth (Login/Register), Creator Course Builder, and Accessible Course Player.

### Phase 2: "Customize Everything" Studio, Certificates & Monetization
**Goal:** Customers can customize every visual and textual aspect without code, sell paid courses, and issue branded certificates.

- [ ] **Customizer Studio (`apps/web` + `apps/api`):**
  - Build live split-screen Studio with instant preview (`postMessage`), Draft/Publish/Rollback versioning.
  - Ship **Automatic WCAG Contrast Validator** + one-click accessible color auto-fix.
  - Add Font selector (allowlisted Google Fonts), Layout Block Editor (landing page & course player), and Copy Override Editor.
  - Ship starter industry presets (*Executive Coaching*, *Academic/School*, *Corporate Compliance*, *Creative Studio*).
- [ ] **Multi-Gateway Monetization & Certificates:**
  - Implement `PaymentGatewayRegistry` + built-in adapters (**ePay Standard Protocol**, **Razorpay**, **Stripe**, **PayPal**, **Manual/Invoice**) + `PaymentGatewayConfig` with `AES-256-GCM` encrypted `test`/`live` credentials.
  - Build schema-driven **Payment Settings UI** in Studio (enable multiple gateways, configure ePay endpoint/hash algorithm/field mapping, set currency/priority routing rules, test gateway connection, customize checkout fields & tax/coupon rules).
  - Implement tenant-scoped idempotent webhook & ePay callback verification (`/api/v1/webhooks/payments/:tenantId/:provider`) + status inquiry fallback.
  - Build declarative Certificate Designer + PDF export + public `/verify/[credentialId]` route.
  - Build React Email templates inheriting tenant logos, colors, and copy.
- [ ] **Custom Domains & Caching:**
  - DNS `CNAME`/TXT verification workflow + On-Demand TLS configuration guide (Caddy / Cloudflare / Vercel).
  - Tag-based SSR caching & dynamic SEO metadata (`sitemap.xml`, OpenGraph).

### Phase 3: AI Copilot Layer & Integration Ecosystem
**Goal:** Plug in provider-agnostic AI copilots and open integration hooks while keeping the platform simple to self-host.

- [ ] **AI Gateway & RAG Pipeline (`apps/api/src/modules/ai`):**
  - Implement `AiProviderAdapter` (Gemini, OpenAI, Anthropic, OpenAI-compatible local models) + encrypted tenant BYOK settings + token quota tracking.
  - Build lesson text/PDF/transcript chunking & vector search strictly filtered by `tenant_id` and `enrolled_course_ids`.
- [ ] **Creator & Learner AI Features:**
  - AI Course Outline & Curriculum Generator (tailored to technical or non-technical domains).
  - Auto-Quiz & Lesson Summary Generator.
  - In-player AI Study Assistant with lesson citations.
- [ ] **Ecosystem & Extensibility:**
  - Outbound Webhooks (`enrollment.created`, `course.completed`, `certificate.issued`) for CRM/Zapier/Slack integration.
  - SCORM/xAPI or LTI import/export adapter (for enterprise/university adoption).
  - Embeddable course widget / headless API keys for external websites.

---

## Review Checklist for Approval

Before moving to Phase 1 implementation, please confirm:
1. **Tech Stack:** Are you happy sticking with **Next.js 15 + Tailwind CSS + shadcn/ui** on the frontend and **NestJS + MongoDB/Mongoose** on the backend?
2. **Tenancy Scope:** Should learners have **tenant-isolated accounts** (recommended for white-label separation) or a single shared cross-tenant login?
3. **Initial Built-In Payment Gateways:** Beyond the **Multi-Gateway Plugin Registry** (`PaymentGatewayAdapter`), confirm if Phase 2 should ship **ePay (Standard Protocol) + Razorpay + Stripe + Manual/Invoice** as the initial built-in adapters, with PayPal and additional regional adapters added incrementally.
4. **AI Default Provider:** Which LLM provider do you want configured as the primary reference adapter first (e.g., Gemini, OpenAI, or Anthropic)?
