# Per-Tenant White-Label Student Google OAuth Plan

This document describes the architecture, configuration, security model, and implementation of **per-tenant white-label Google Sign-In for students** in OpenLMS.

> **Important Scope Decisions**
> - **Additive (does not replace existing auth)**: The existing static `GoogleStrategy` and `/api/v1/auth/google` route remain intact. Tenant white-label Google OAuth runs under dedicated `/api/v1/auth/tenant/google*` endpoints.
> - **Student-only**: Tenant Google OAuth is strictly for learners (`LEARNER`). Academy admins, owners, instructors, and reviewers must sign in with email and password.
> - **Post-login redirect**: Students are redirected to the academy homepage (`/`) by default (unless a safe non-`/studio` `next` path is provided).

---

## Architecture & OAuth Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Learner as Student Browser
    participant Web as Tenant Storefront (learn.thecoder.in/login)
    participant API as OpenLMS API (/api/v1/auth/tenant/google)
    participant DB as MongoDB (tenant_auth_configs + memberships)
    participant Google as Google OAuth 2.0

    Learner->>Web: Open /login -> GET /api/v1/auth/tenant/providers?tenant=<slug>
    Web-->>Learner: Show "Continue with Google" (student login only, if enabled)

    Learner->>API: Click Google button -> GET /api/v1/auth/tenant/google?tenant=<slug>&next=/
    API->>DB: Load tenant google_client_id + compute redirect_uri on tenant origin
    API-->>Learner: 302 Redirect to accounts.google.com (with HMAC-signed state)

    Learner->>Google: Approve Academy Consent Screen
    Google-->>API: GET https://learn.thecoder.in/api/v1/auth/tenant/google/redirect?code=...&state=...
    Note over Web,API: Proxied by Next.js /api/v1 rewrite on learn.thecoder.in (same-origin)

    API->>API: Verify HMAC state + one-time nonce + exchange code using decrypted clientSecret
    API->>DB: Find/create User + check Membership
    Note over API,DB: Reject existing TENANT_OWNER/ADMIN/INSTRUCTOR/REVIEWER with reason=admin_password_required
    API-->>Learner: Set HttpOnly access_token cookie on tenant origin + 302 to /
```

---

## 1. Shared Contracts & Plan Capability (`@openlms/types`)

- **Plan Capability** (`packages/types/src/tenant.ts`):
  - `customAuthProviders?: boolean` configurable per tier in `apps/api/plans.config.json`.
  - When `SAAS_PLANS_ENABLED=false` (open-source / self-hosted mode), custom auth providers are unrestricted.
- **Google Auth Config Contracts** (`packages/types/src/auth.ts`):
  - `TenantGoogleAuthConfigInputSchema`:
    - `enabled: boolean`
    - `clientId: string`
    - `clientSecret?: string` (optional on update to preserve saved encrypted secret)
    - `allowSignUp?: boolean` (default `true`; restricts Google login to existing students when `false`)
  - `TenantAuthConfigSummary`: returns masked config (`hasClientSecret`, `clientSecretPreview`, `callbackUrls`, etc.)—never exposes plaintext secrets.
  - `PublicAuthProvidersResponse`: returns `{ google: { enabled, allowSignUp } }` with zero secrets.

---

## 2. Backend Storage, Encryption & Flow (`apps/api`)

### 2.1 MongoDB Collection: `tenant_auth_configs`
Schema: `apps/api/src/modules/auth/schema/tenant-auth-config.schema.ts`
- `tenant_id` (`ObjectId`, unique, indexed)
- `google_enabled` (`boolean`, default `false`)
- `google_client_id` (`string`)
- `google_client_secret_encrypted` (`string`, encrypted with AES-256-GCM via `CredentialEncryptionService`)
- `google_allow_signup` (`boolean`, default `true`)

### 2.2 `TenantGoogleOAuthService`
Service: `apps/api/src/modules/auth/service/tenant-google-oauth.service.ts`

1. **Additive Design**: Leaves Passport's static `GoogleStrategy` and `/api/v1/auth/google` untouched.
2. **Signed `state` (CSRF, Replay & Open-Redirect Protection)**:
   - Payload: `{ tenantId, slug, origin, basePath, nextPath, nonce, exp }`.
   - Signed with HMAC-SHA256 (`JWT_SECRET_KEY`), short 10-minute TTL, and one-time nonce replay check stored in `CacheService`.
   - `nextPath` is sanitized to prevent open redirects and strips `/studio`, `/login`, `/register`, defaulting to `'/'`.
3. **Callback Verification (`GET /api/v1/auth/tenant/google/redirect`)**:
   - Validates HMAC signature, expiry, and nonce.
   - Exchanges authorization `code` with `https://oauth2.googleapis.com/token` using the tenant's decrypted `clientSecret` and exact `redirect_uri`.
   - Fetches user profile from `https://openidconnect.googleapis.com/v1/userinfo` requiring `email_verified === true`.
   - Checks user and membership:
     - Existing user with studio staff role (`TENANT_OWNER`, `TENANT_ADMIN`, `INSTRUCTOR`, `REVIEWER`) → rejected with `reason=admin_password_required`.
     - Existing suspended user or membership → rejected with `reason=unauthorized`.
     - New user (or user without membership in this tenant) → checks `tenant.settings.allowSelfSignup !== false` AND `google_allow_signup !== false` (otherwise rejected with `reason=signup_disabled`), then creates user (`AuthProvider.GOOGLE`) and assigns `[TenantRole.LEARNER]`.
   - Issues standard OpenLMS JWT (`{ id, email, sub, tid, roles, isSuperAdmin: false }`), sets `HttpOnly` `access_token` cookie on the tenant origin, and redirects to `${origin}${basePath}${safeDest}` (defaults to `/`).

### 2.3 Endpoints (`AuthController`)
Controller: `apps/api/src/modules/auth/controller/auth.controller.ts`

- **Public runtime discovery**:
  - `GET /api/v1/auth/tenant/providers` (supports tenant host header or `?tenant=<slug>`)
- **Student OAuth start & callback**:
  - `GET /api/v1/auth/tenant/google?tenant=<slug>&next=<path>`
  - `GET /api/v1/auth/tenant/google/redirect`
- **Tenant Admin Configuration** (`@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)`, `@RequirePermissions(Permission.TENANT_MANAGE)`):
  - `GET /api/v1/auth/tenant-config/google` — masked config + computed **Authorized Redirect URI(s)**.
  - `PUT /api/v1/auth/tenant-config/google` — validates with Zod, enforces `customAuthProviders` plan capability when `SAAS_PLANS_ENABLED=true`, encrypts `clientSecret`, preserves existing secret when omitted/masked.
  - `DELETE /api/v1/auth/tenant-config/google` — clears tenant custom Google credentials.

---

## 3. Studio Configuration & Storefront Login UX (`apps/web`)

### 3.1 Studio Configuration Panel
Component: `apps/web/src/components/studio/settings/TenantGoogleAuthPanel.tsx` (rendered inside Studio Settings).
- Toggle **Enable "Continue with Google" (Students)** and **Allow new students to sign up via Google**.
- Inputs for `Google Client ID` and `Google Client Secret` (masked saved indicator, leave blank to keep existing secret).
- Copyable **Authorized Redirect URIs** for Google Cloud Console setup:
  - Production/custom domain: `https://<primaryHost>/api/v1/auth/tenant/google/redirect`
  - Local development: `http://localhost:3000/api/v1/auth/tenant/google/redirect`
- Plan-gating notice when `SAAS_PLANS_ENABLED=true` and the active plan does not include `customAuthProviders`.

### 3.2 Storefront Login & Register Form
Component: `apps/web/src/components/auth/TenantAuthForm.tsx`
- Fetches `GET /api/v1/auth/tenant/providers?tenant=<slug>` on load.
- Renders **"Continue with Google"** only when:
  - `google.enabled === true`,
  - the login is **not** targeting `/studio` (admins use email/password), and
  - for registration mode, `google.allowSignUp !== false`.
- Displays clear inline notices for `?reason=` values (`admin_password_required`, `signup_disabled`, `oauth_cancelled`, `oauth_failed`).

---

## 4. Verification Checklist

- **API unit tests**: `apps/api/src/modules/auth/service/tenant-google-oauth.service.spec.ts`
  - Secret encryption, masking, and preservation on partial updates.
  - Plan gating when `SAAS_PLANS_ENABLED=true`.
  - `/studio` `next` path sanitization and default redirect to `/`.
  - New student gets `LEARNER` membership.
  - State replay rejection (`reason=oauth_failed`).
  - Existing admin/staff login blocked (`reason=admin_password_required`).
- **Web auth session tests**: `apps/web/src/lib/__tests__/auth-session.spec.ts`
  - Learners route to `/`; admins, instructors, reviewers, and super admins route to `/studio`.
- **Commands**:
  ```bash
  pnpm --filter @openlms/types build && pnpm --filter @openlms/types test
  pnpm --filter @openlms/api build && pnpm --filter @openlms/api test -- src/modules/auth/
  pnpm --filter @openlms/web typecheck && pnpm --filter @openlms/web lint && pnpm --filter @openlms/web test
  ```
