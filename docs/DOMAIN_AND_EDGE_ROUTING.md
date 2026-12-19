# Custom Domains, CNAME Resolution & Vercel Edge Routing

This document explains how OpenLMS resolves custom academy domains (such as `learn.thecoder.in`) and subdomains (`<slug>.<PLATFORM_BASE_DOMAIN>`), how **Pro / Platinum Vercel Edge routing** works when enabled via environment config, and how edge cases are handled.

---

## Configuration Flags Overview

| Variable | App | Purpose |
|---|---|---|
| `PLATFORM_BASE_DOMAIN` | `apps/api` | Root domain for tenant subdomains (`<slug>.<PLATFORM_BASE_DOMAIN>`) |
| `NEXT_PUBLIC_ROOT_DOMAIN` | `apps/web` | Client/middleware root domain matching `PLATFORM_BASE_DOMAIN` |
| `CUSTOM_DOMAINS_ENABLED` | `apps/api` | Enables (`true`) or disables (`false`) custom domain management & Studio **Domains** UI |
| `CUSTOM_DOMAIN_CNAME_TARGET` | `apps/api` | Default CNAME target shown to tenants on standard/VPS routing (falls back to `cname.<PLATFORM_BASE_DOMAIN>`) |
| `VERCEL_EDGE_ROUTING_ENABLED` | `apps/api` | Enables Vercel Edge domain/subdomain routing when `true` (keep `false` for pure self-hosted/open-source) |
| `VERCEL_AUTH_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID` | `apps/api` | Vercel Domains API credentials used when `VERCEL_EDGE_ROUTING_ENABLED=true` |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_VERCEL_CNAME_TARGET` | `apps/api` | Optional Cloudflare for SaaS / DNS override automation |
| `SAAS_PLANS_ENABLED` | `apps/api` | Enables tier quotas from `apps/api/plans.config.json` (`true` for SaaS, `false` for unlimited open-source) |

---

## 1. Adding & Verifying a Custom Domain (`learn.thecoder.in`)

How a custom domain connects depends on two checks in `TenantService`:
1. `VERCEL_EDGE_ROUTING_ENABLED=true` (and Vercel credentials configured), **AND**
2. The tenant's active plan in `plans.config.json` has `edgeHosting: true` (`Pro` / `Platinum`).

If both are true, the domain uses Vercel Edge routing; otherwise it uses standard `CUSTOM_DOMAIN_CNAME_TARGET` (or Cloudflare for SaaS if configured).

```mermaid
sequenceDiagram
    autonumber
    actor Creator as Academy Admin (Studio)
    participant API as OpenLMS API (TenantService)
    participant DB as MongoDB (tenant_domains)
    participant DNS as Public DNS (Registrar)
    participant CF as Cloudflare for SaaS (Optional)
    participant Vercel as Vercel Domains API (Pro/Platinum Only)

    Creator->>API: POST /api/v1/tenants/current/domains (host: learn.thecoder.in)
    API->>API: Check CUSTOM_DOMAINS_ENABLED + Plan Entitlements
    alt Pro/Platinum AND VERCEL_EDGE_ROUTING_ENABLED=true
        API->>Vercel: addDomainToProject("learn.thecoder.in")
        Vercel-->>API: cnameTarget (e.g. cname.vercel-dns.com) + externalChallenges
    else Starter OR VERCEL_EDGE_ROUTING_ENABLED=false
        opt Cloudflare Enabled
            API->>CF: addCustomHostname("learn.thecoder.in")
        end
        API->>API: Use CUSTOM_DOMAIN_CNAME_TARGET (or cname.<PLATFORM_BASE_DOMAIN>)
    end
    API->>DB: Save domain (dns_verified: false, ssl_status: pending, token)
    API-->>Creator: Show CNAME Target + _openlms.learn.thecoder.in TXT token

    Creator->>DNS: Publish CNAME + TXT record at Registrar
    Creator->>API: POST /api/v1/tenants/current/domains/:id/verify
    API->>DNS: resolveTxt("_openlms.learn.thecoder.in")
    alt TXT token missing or mismatch
        API-->>Creator: 400 BadRequest (TXT verification failed)
    else TXT token matches
        opt Vercel Edge Active for Plan
            API->>Vercel: verifyDomainOnProject("learn.thecoder.in")
            alt CNAME does not point to Vercel yet
                API-->>Creator: 400 BadRequest (Point CNAME to Vercel target and retry)
            end
        end
        API->>DB: Update dns_verified=true, ssl_status=active
        API->>API: Clear Redis tenant:host and tenant:tls caches
        API-->>Creator: Verified! Domain ready for learners
    end
```

---

## 2. How a Student Lands on the Right Academy via CNAME

When a student visits `https://learn.thecoder.in/courses`, DNS points the custom host to OpenLMS (or Vercel Edge), Next.js middleware rewrites the route internally using the `Host` header, and the backend resolves the tenant from `tenant_domains`.

```mermaid
sequenceDiagram
    autonumber
    actor Student as Student Browser
    participant DNS as DNS Resolver
    participant Edge as Reverse Proxy / Vercel Edge CDN
    participant MW as Next.js Middleware (apps/web)
    participant SSR as Next.js App Router /[tenant]/courses
    participant API as OpenLMS API (/tenants/resolve)
    participant Cache as Redis / MongoDB

    Student->>DNS: Lookup learn.thecoder.in
    DNS-->>Student: CNAME -> target server / Edge IP

    Student->>Edge: HTTPS Request GET https://learn.thecoder.in/courses
    opt Self-Hosted TLS Proxy (Ask Check before issuing SSL)
        Edge->>API: GET /api/v1/tenants/domains/tls-check?domain=learn.thecoder.in
        API->>Cache: Check active verified domain
        API-->>Edge: 200 OK (Allowed) OR 404 (Reject SSL)
    end

    Edge->>MW: Forward GET /courses with Host: learn.thecoder.in
    MW->>MW: resolveTenantRouting(pathname: "/courses", hostname: "learn.thecoder.in")
    Note over MW: Non-root host rewritten internally to /learn.thecoder.in/courses (browser URL stays clean) and x-tenant-host header is injected

    MW->>SSR: Internal Render app/(home)/[tenant]/courses
    SSR->>API: GET /api/v1/tenants/resolve?host=learn.thecoder.in
    API->>Cache: resolveByHost("learn.thecoder.in")
    Cache-->>API: Domain matched -> Tenant "thecoder" (TheCoder Academy)
    API-->>SSR: ResolvedTenantContext (tenantId, slug: "thecoder", status: "active")

    SSR-->>Student: Branded TheCoder Courses Page (URL stays learn.thecoder.in/courses)
```

> **Note on URL rewriting**: `apps/web/src/middleware.ts` rewrites custom/subdomain requests internally to `/<hostname>/...` with `x-openlms-base-path: ""`. As a result, all tenant links stay root-relative (`/courses`, `/studio`) and the browser stays on `learn.thecoder.in`. Path-based local dev (`http://localhost:3000/thecoder`) instead sets `x-openlms-base-path: "/thecoder"`.

---

## 3. How Pro & Platinum Vercel Edge Routing Works

When **`VERCEL_EDGE_ROUTING_ENABLED=true`** and a user upgrades from **Starter** to **Pro** or **Platinum** (`edgeHosting: true` in `plans.config.json`):

```mermaid
sequenceDiagram
    autonumber
    actor Owner as Account Owner
    participant Billing as PlatformBilling / Plan Upgrade
    participant TenantSvc as TenantService.applyPlanChange
    participant CF as Cloudflare DNS API
    participant Vercel as Vercel Domains API
    participant Cache as Redis Tenant Cache

    Owner->>Billing: Upgrade Starter -> Pro or Platinum
    Billing->>TenantSvc: applyPlanChange(tenantId, "pro")
    TenantSvc->>TenantSvc: Check shouldUseVercelForPlan("pro") -> true

    TenantSvc->>CF: ensureVercelEdgeSubdomain("thecoder.<baseDomain>")
    CF-->>TenantSvc: Create/Update proxied CNAME -> cname.vercel-dns.com
    TenantSvc->>Vercel: addDomainToProject("thecoder.<baseDomain>")

    loop Every existing custom domain on tenant
        TenantSvc->>Vercel: addDomainToProject(customHost)
    end

    TenantSvc->>Cache: Invalidate tenant:host, tenant:slug, tenant:id keys
    Note over Owner,Vercel: Wildcard subdomain stays on VPS for Starter while this Pro/Platinum subdomain routes via Vercel Edge
```

When an account later **downgrades back to Starter** (or expires to `demo`):
1. `applyPlanChange` removes `<slug>.<PLATFORM_BASE_DOMAIN>` from the Vercel project via `VercelDomainsService.removeDomainFromProject`.
2. It removes the Cloudflare subdomain CNAME override via `CloudflareDomainsService.removeDnsRecord`, reverting traffic cleanly to the default platform wildcard / VPS route.

---

## 4. Edge Cases Handled Automatically

| Edge Case | What Happens | Implementation Behavior |
|---|---|---|
| **Domain added + CNAME pointed, but owner hasn't clicked Verify DNS yet** | Blocked safely | `resolveByHost` checks `domain.type === 'custom' && domain.dns_verified !== true` and returns `null` (404 storefront, `tls-check` refuses SSL). |
| **Unauthorized domain CNAME pointed at server IP** | Rejected at TLS & API layers | `tls-check` returns `404`; `resolveByHost` finds no `tenant_domains` row matching the rogue host. |
| **Visitor opens custom domain of a paused academy (`plan_limit` downgrade)** | Clean Paused Screen | `resolveByHost` returns `null` (Studio & API traffic blocked), while `GET /tenants/resolve` falls back to `getPausedTenantSummary` to show a branded paused screen. |
| **User plan changed directly in MongoDB without API restart** | Auto-reconciled | `ensureTenantPlanSynced` compares `owner.entitled_plan` vs `tenant.plan` and runs `reconcileOwnerWorkspaces` before populating cache. |
| **Open-Source / VPS mode (`VERCEL_EDGE_ROUTING_ENABLED=false`)** | Zero Vercel dependency | Even if a plan sets `edgeHosting: true`, `shouldUseVercelForPlan` evaluates `false` and routes through `CUSTOM_DOMAIN_CNAME_TARGET`. |
| **`CUSTOM_DOMAINS_ENABLED=false`** | Feature disabled cleanly | **Domains** is hidden from Studio navigation and domain CRUD endpoints return `403 Forbidden`. |

---

## Related Source Files

- [TenantService](../apps/api/src/modules/tenant/tenant.service.ts) (`resolveByHost`, `addCustomDomain`, `verifyCustomDomain`, `applyPlanChange`, `checkTlsAllowed`)
- [VercelDomainsService](../apps/api/src/modules/tenant/vercel-domains.service.ts)
- [CloudflareDomainsService](../apps/api/src/modules/tenant/cloudflare-domains.service.ts)
- [Next.js Middleware](../apps/web/src/middleware.ts) & [tenant-routing.ts](../apps/web/src/lib/tenant-routing.ts)
- [CustomDomainsPanel.tsx](../apps/web/src/components/studio/settings/CustomDomainsPanel.tsx)
