# ClassRoot Pricing, Entitlements, and Usage Plan

## Implementation status

The approved plan has been implemented across the shared contracts, API, and
pricing/workspace/video experiences. The original implementation decisions
below are recorded for rollout and maintenance; this document is no longer
awaiting approval.

The scope is the finalized Free, Starter, Pro, and Scale tiers; monthly and
annual price selection; account subscriptions; academy-level quotas; monthly
active-student measurement; public plan and workspace quota APIs; and the
pricing, workspace, and video-upload experiences. Self-hosting remains a
separate open-source option, not a paid account plan. All plans keep
`commissionPercent: 0`; tenant payment gateway configuration remains BYOK.

## Existing implementation found

- The monorepo shares types and Zod contracts through `packages/types`, but the
  current static `PLAN_ENTITLEMENTS` and the API's `apps/api/plans.config.json`
  are separate plan sources.
- `PlanCatalogService` loads that JSON, syncs it into MongoDB's
  `platform_plans` collection, and caches catalog reads. The current catalog
  has `demo`, `starter`, `pro`, and `platinum` tiers, with prices and quotas
  that differ from the requested values.
- Account entitlement is currently read from `users.entitled_plan` and
  `entitled_plan_expires_at`; the selected plan is also copied to each tenant.
  There is no `TenantSubscription` record, billing cycle, active-student
  counter, or grace-period state. Paid checkout is an order-based, one-time
  checkout, and fulfillment currently assigns a fixed 30-day expiry.
- `GET /api/v1/platform-plans` and `/api/v1/platform-billing/plans` already
  expose plan data. The landing app's `/pricing` page reads the public catalog;
  its plan cards and checkout hook currently assume monthly-only prices.
- The workspace console uses `/api/v1/tenants/my-workspaces`; the API returns
  courses and videos per academy. `GET /api/v1/tenants/current/usage` is scoped
  to the current academy. The requested account-wide quotas response does not
  exist.
- Course creation already checks a plan limit, video upload initiation already
  checks per-academy count and per-file size, and the video library already
  checks size before starting the upload. These checks use the old catalog and
  do not provide the requested YouTube exemption or MAU usage.
- Local password login resolves tenant membership roles in `AuthService`.
  Tenant Google OAuth has a separate success path. Membership roles include
  `LEARNER`, which gives a reliable basis for excluding staff logins from MAU.
- `CacheService` supports values and counters, but not Redis Set operations.
  It falls back to process-local memory when Redis is unavailable, so it cannot
  be the durable source of unique, multi-instance MAU counts.
- The initial worktree status reported changes in the landing pricing client,
  landing home client, and routing documentation, plus new policy pages. A
  later status check no longer reported those entries; this planning task did
  not edit them. Recheck the worktree before implementation and preserve any
  restored or otherwise user-owned changes.

## Recommended plan contract

Make a shared, strongly typed `PLANS` definition in `@openlms/types` the
canonical source consumed by both NestJS and Next.js. The API may continue
syncing this definition to `platform_plans` as a read/cache replica, but must
not let a second JSON catalog override finalized customer prices or quotas.
Expose numeric byte values, `null` for unlimited courses, stable plan IDs,
human-readable file-size labels, and explicit feature flags. Keep technical
hosting/routing fields internal; do not return or render them as customer
pricing copy.

| Plan ID | Monthly | Annual | Academies | Courses / academy | Active students / month / academy | Hosted videos / academy | Max video file |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `free` | ₹0 | ₹0 | 1 | 1 | 25 | 5 | 100 MB |
| `starter` | ₹999 | ₹9,999 | 1 | 10 | 250 | 50 | 500 MB |
| `pro` | ₹2,499 | ₹24,999 | 2 | 50 | 1,000 | 200 | 1 GB |
| `scale` | ₹5,999 | ₹59,999 | 3 | Unlimited | 3,000 | 500 | 2 GB |

Use bytes as the enforcement unit (MiB/GiB multiples) and format labels as
100 MB, 500 MB, 1 GB, and 2 GB in the UI and errors. Annual prices are
pre-tax and equal ten monthly payments. Checkout and invoices must make the
18% GST addition explicit. The extra-student add-on is +1,000 monthly active
students for ₹999/month; do not invent an annual add-on discount.

Feature flags should represent: external/unlisted YouTube links allowed
without quota; free subdomain on all plans; custom domain and automatic SSL
on paid plans; ClassRoot badge on Free and Starter only; certificates and
BYOK AI Study Tutor on Pro and Scale; and webhooks/API plus priority support
on Scale. The public contract and pricing copy must state that all plans have
0% platform commission and tenants connect their own payment gateways.

## Target architecture and behavior

### Shared plan and account subscription

1. Add the canonical `PLANS` contract to the shared types package. Preserve
   existing entitlements consumed by the application while adding annual
   price, MAU quota, hosted-video quota, `commissionPercent`, and explicit
   features. Keep the public API shape stable where possible.
2. Introduce a persisted account subscription keyed to the paying account
   owner, with `planId`, `billingCycle`, status, extra-student packs,
   period start/end, and grace-period end. Subscription state, not the
   duplicated tenant plan or legacy user plan field, becomes authoritative for
   hosted account entitlements. Continue projecting the effective plan to
   existing tenant/user fields only as a compatibility measure while callers
   are migrated.
3. Extend checkout orders with the chosen billing cycle and exact pre-tax
   amount, GST amount, and total charged. Fulfillment must activate/update the
   subscription for the purchased term and be idempotent on repeated webhook
   or verification calls. Keep tenant gateway credentials and course revenue
   flows separate from platform-hosting billing.
4. Publish `GET /api/v1/pricing/plans` as the customer-facing plan contract;
   preserve existing plan endpoints as compatibility aliases during rollout.
   The Next.js `/pricing` page should consume this contract rather than
   maintain plan constants of its own.

### Usage, quotas, and warnings

- Academies are account-level; course and hosted-video limits are per
  academy. Enforce these using the canonical subscription plan. Continue to
  count existing courses consistently and check both course creation and
  publishing paths. Count pending video uploads toward the video limit so
  concurrent initiation cannot exceed the quota; exclude deleted assets.
- On file upload initiation enforce both per-academy hosted-video count and
  maximum file bytes before reserving storage. Return a clear plan-specific
  message. The browser should display the same limit and reject an oversized
  file before making the initiate request.
- External and unlisted YouTube embeds are not hosted assets and bypass both
  hosted-video count and file-size checks. Keep this rule in the video/content
  model and backend enforcement, not only in a frontend control. Existing
  multipart upload initiation is file-only; inspect the actual embed lesson
  source values before adding the exemption.
- Count a successful login only when the authenticated tenant membership
  includes `LEARNER`; do not count academy owners, admins, or instructors.
  Cover local login and Google OAuth success paths. Use a unique
  `(tenantId, month, studentId)` durable record or equivalent idempotent
  write-through alongside a Redis Set so Redis loss, restarts, or multiple API
  instances cannot undercount or inflate usage. Add the required Set support
  deliberately; do not use the process-local cache fallback as authoritative.
- MAU is a soft cap: never block a learner from an active course. At 80% and
  100%, persist a warning state and notify the academy admin through a
  workspace banner and email. On reaching 100%, start a 72-hour grace period
  before displaying the upgrade/add-on prompt. Make warning delivery
  idempotent per academy and month.
- `GET /api/v1/workspace/quotas` should return account plan and billing
  summary plus each owned academy's course, video, and MAU usage/limits,
  video-size label, warning level, and grace-period end. Restrict account-wide
  data to the account owner (or explicitly authorized account manager).
  Retain current academy usage routes for existing callers.

### Frontend

- Pricing: monthly/annual selector, “Save 2 Months” label, “+ 18% GST” under
  paid prices, visible 0% commission/BYOK message, Self-Hosted ₹0 open-source
  callout, and add-on note. Scrub `OpenLMS` branding from this customer-facing
  page and remove technical hosting, video-processing, bandwidth, and storage
  terminology. Do not remove accurate internal technical documentation.
- Workspace: fix singular/plural wording in Account Plan; show
  `Active Students used/limit` beside Programs and Videos for every academy;
  show understated 80%/100% warnings and a one-click pricing/upgrade action.
- Video Library: display the maximum file size and unlimited YouTube-link
  allowance before upload; reject oversized files before `uploadVideoMultipart`
  runs. Preserve the existing upload cancellation/progress behavior.

## Technical challenges and decisions to confirm

1. **Recurring billing is not implemented.** Existing platform adapters create
   one-time checkout sessions; the current fixed 30-day expiry is not recurring
   subscription processing. The plan below assumes one-time prepayment for a
   selected monthly or annual term, renewed by another checkout. Automatic
   renewals would require provider-specific subscription APIs, renewal
   webhooks, retries, cancellation, and payment-failure states; approve that
   additional scope explicitly if required.
2. **Annual subscription versus MAU window.** The requested Redis key uses
   `YYYY-MM`, while the quota is described as “per billing month.” Recommend
   UTC calendar-month buckets for MAU, even on annual plans, with subscription
   dates controlling paid access only. Confirm this interpretation before
   implementation.
3. **Existing ID and data compatibility.** Map `demo` to `free` and `platinum`
   to `scale` at the normalization boundary; preserve aliases for old orders
   and records. Do not rewrite or discard existing subscription-order history.
   Existing users may have plan expiry dates but no recoverable billing-cycle
   history. Migration must preserve their current paid-through date and derive
   period metadata conservatively; do not silently shorten access or charge
   them again.
4. **Account versus tenant data.** The current owner plan is user-based and
   copied to tenants, but requested academy MAU is tenant-scoped. The new
   subscription should be account-owner scoped; store MAU per academy/month
   and sum it only if a future account-wide MAU quota is explicitly introduced.
5. **Threshold semantics.** Recommend warning once on first crossing 80% and
   100%, and starting the 72-hour grace timer only on the first 100% crossing.
   Falling below a threshold should not re-send that month's warning. This
   avoids repeated email bursts and unstable timers.
6. **Course/video counting.** Confirm whether drafts consume course slots.
   Current creation enforcement counts courses; the requirement mentions both
   creating and publishing. Recommend all non-deleted courses consume a slot
   from creation to keep displayed usage and enforcement aligned. Pending
   video uploads should consume a slot until completed, aborted, or expired.
7. **Self-hosted product boundary.** Self-hosted is an open-source deployment
   option and does not have ClassRoot-managed subscription enforcement. Keep
   the card informational rather than presenting it as another hosted quota
   plan.
8. **Database/index and Redis reliability.** Add a unique monthly learner
   activity index and retention policy for detailed activity if needed.
   Redis should accelerate unique-membership checks, not be the only durable
   source. Do not treat Redis outages as zero MAU.

## Files changed or created

The following inventory is based on the current repository. Add only directly
needed files discovered during implementation; do not create a second
customer-facing plan source.

### Shared contracts

- **Create** `packages/types/src/plans.ts` — canonical typed plan definitions,
  plan IDs, quotas, and feature flags.
- `packages/types/src/index.ts` re-exports the plan contract through
  `tenant.ts`.
- **Modify** `packages/types/src/tenant.ts` — extend entitlement and plan
  configuration types, checkout billing-cycle input, subscription/quota
  response contracts, and legacy ID normalization where defined.
- **Modify** `packages/types/src/__tests__/contracts.spec.ts` — focused
  validation/compatibility contract tests.

### API

- **Modify** `apps/api/src/modules/platform-plans/plan-catalog.service.ts` —
  consume/sync canonical shared plans instead of treating the API JSON as the
  competing source of truth.
- **Modify** `apps/api/src/modules/platform-plans/schemas/platform-plan.schema.ts`
  — add persisted annual/MAU/add-on/feature fields if retaining the existing
  Mongo read replica.
- **Create** `apps/api/src/modules/platform-plans/pricing.controller.ts` —
  expose `GET /pricing/plans` while retaining the existing catalog endpoint.
- **Modify** `apps/api/src/modules/platform-plans/platform-plans.service.spec.ts`
  — cover canonical plan projection and compatibility.
- The legacy JSON catalog remains available for non-canonical custom tiers.
  Canonical plans are always sourced from `PLANS`; the JSON cannot override
  their prices or entitlements.
- **Create** `apps/api/src/modules/subscription/schemas/tenant-subscription.schema.ts`
  and `apps/api/src/modules/subscription/subscription.service.ts` — persist and
  update account subscription terms.
- **Create** `apps/api/src/modules/tenant/schemas/monthly-student-activity.schema.ts`
  and `apps/api/src/modules/tenant/schemas/monthly-student-usage.schema.ts` —
  persist unique monthly login activity and warning state.
- **Modify** `apps/api/src/modules/platform-billing/schemas/platform-subscription-order.schema.ts`
  — retain purchased cycle and monetary breakdown for idempotent fulfillment.
- **Modify** `apps/api/src/modules/platform-billing/platform-billing.module.ts`
  and `apps/api/src/modules/platform-billing/platform-billing.service.ts` —
  register the subscription model and activate the correct term on payment.
- **Modify** `apps/api/src/modules/platform-billing/platform-billing.service.spec.ts`
  — cover monthly/annual amount selection, fulfillment, and repeated
  verification.
- **Create** `apps/api/src/modules/tenant/monthly-active-student.service.ts`
  and its focused spec — record eligible logins, compute usage, and detect
  threshold crossings.
- **Modify** `apps/api/src/modules/cache/cache.service.ts` — add the narrowly
  required Redis Set operation(s), with explicit durable fallback behavior.
- **Modify** `apps/api/src/modules/tenant/tenant.module.ts` and
  `apps/api/src/modules/tenant/tenant.service.ts` — wire activity/quota
  services; return MAU usage with each academy; resolve effective plan from
  subscription state while maintaining compatibility.
- **Create** `apps/api/src/modules/workspace/workspace.controller.ts` and
  `apps/api/src/modules/workspace/workspace.module.ts` — authenticated
  `GET /workspace/quotas` response using owner-scoped account data.
- **Modify** `apps/api/src/app.module.ts` — register the workspace module if
  introduced.
- **Modify** `apps/api/src/modules/auth/service/auth.service.ts` and
  `apps/api/src/modules/auth/service/tenant-google-oauth.service.ts` — record
  successful learner logins through the same MAU service; ensure staff are
  excluded and failed logins do not count.
- **Modify** `apps/api/src/modules/course/service/course.service.ts` —
  enforce course quota consistently at create and publish transitions.
- **Modify** `apps/api/src/modules/video/service/video.service.ts` —
  enforce hosted-video count and max size using effective subscription
  entitlements; keep external embeds outside this upload path.
- **Add focused tests** alongside the affected tenant, auth, course, video,
  platform-billing, and platform-plan service specs for quota boundaries,
  duplicate logins, staff exclusion, Redis loss/recovery, and warning behavior.

### Next.js apps

- **Modify** `apps/landing/src/components/DedicatedPricingClient.tsx` —
  monthly/annual presentation, pricing copy, tax and BYOK/commission
  disclosures, self-hosted callout, and add-on note.
- **Modify** `apps/landing/src/components/AuthCheckoutModal.tsx` and
  `apps/landing/src/lib/use-saas-billing.ts` — display selected cycle and send
  it with checkout; retain current checkout-provider behavior.
- **Modify** `apps/landing/src/lib/server-plans.ts` — consume the public
  pricing contract with a safe typed fallback if the API is unavailable.
- **Modify** `apps/web/src/app/workspace/page.tsx` — correct grammar; render
  per-academy MAU, warning levels, and upgrade links using account quota data.
- **Modify** `apps/web/src/lib/client/tenant-usage.ts` and
  `apps/web/src/app/(home)/[tenant]/studio/programs/videos/page.tsx` — expose
  plan size guidance and immediate client-side upload validation.
- **Modify** `apps/web/src/lib/client/video-upload.ts` only if validation is
  placed in the shared upload function; avoid duplicating UI and helper
  validation.
- **Modify** `apps/web/src/components/tenant/SiteChrome.tsx` and the embedded
  course page — show the ClassRoot badge on plans that retain branding.
- **Add focused UI/utility tests** in existing test locations for plural
  labels, thresholds, billing-cycle prices, and rejection before upload
  initiation.

## Migration and rollout

The implementation adds Mongo schemas and indexes but does not include an
automatic backfill script. Existing user entitlement fields remain a
compatibility fallback; paid checkout creates/updates subscription records.
Before production rollout, operators should verify existing paid-through
dates, sync the canonical plan mirror, and decide whether to backfill existing
accounts without shortening their current access.

1. **Preflight:** verify deployment references to `PLATFORM_PLANS_CONFIG_PATH`,
   active plan IDs, order history, user expiry fields, existing tenant plan
   copies, and Redis availability. Preserve all unrelated working-tree edits.
2. **Additive schema rollout:** deploy new optional subscription and activity
   fields/indexes before changing entitlement reads. Do not drop or rewrite
   old plan/order fields.
3. **Backfill subscriptions:** create one account subscription per owner from
   the current effective user entitlement. Preserve an unexpired
   `entitled_plan_expires_at` as the paid-through date; map `demo`/`platinum`
   aliases to `free`/`scale`. Where historical cycle start cannot be proven,
   record a conservative migration start and preserve the known end date.
   Review ambiguous expired plans rather than granting paid access
   indefinitely.
4. **Seed canonical plan mirror:** sync the shared `PLANS` values into the
   existing `platform_plans` collection, verify prices/quotas and public
   visibility, then stop runtime reads of `apps/api/plans.config.json`.
   Keep the JSON during at least one rollout as rollback evidence, then remove
   it only after config references are cleared.
5. **Deploy instrumentation and enforcement:** enable MAU recording before
   showing usage-based warnings. Backfill no student history; MAU starts from
   deployment because historical monthly login events are not retained.
   Enable enforcement behind the existing `SAAS_PLANS_ENABLED` switch and
   verify counts before making it the default.
6. **Deploy API/UI consumers:** maintain old plan endpoints and legacy ID
   normalization until landing and web clients are deployed. Compare
   `/workspace/quotas` to existing academy usage before switching the console.
7. **Rollback:** preserve legacy user/tenant plan fields and order data until
   subscription reads, billing renewals, and quotas have been stable. Rollback
   should switch reads back without deleting new records.

## Verification plan after approval

- Shared package build and contract tests verify exact IDs, annual prices,
  quotas, byte caps, feature flags, and zero commission.
- API unit tests verify catalog projection, old-ID normalization,
  subscription fulfillment/idempotency, 80%/100% crossings, 72-hour grace,
  per-academy MAU uniqueness, learner-only login accounting, and soft-cap
  behavior.
- Course/video tests verify quota boundary behavior, pending-upload counting,
  file-size rejection before storage initialization, and no hosted quota
  charge for YouTube/external content.
- Frontend tests verify monthly/annual displayed amounts plus GST disclosure,
  pluralized account-plan copy, 0/limit MAU metrics, warning links, and
  file-size rejection before the upload-initiate network request.
- Run the repository's focused package tests and typechecks first; run the
  broader monorepo build/test suite after affected targeted checks pass.

## Decisions applied

- Monthly and annual terms are prepaid through the existing one-time payment
  adapters; automatic renewal is not introduced.
- MAU uses UTC calendar-month keys, including on annual subscriptions.
- Course quota enforcement counts courses at creation and publication.
- Account-wide quotas are restricted to the account owner.

## Verification results

- Shared types build and plan contract tests pass.
- API typecheck and Nest build pass; all 42 API test suites pass (133 tests).
- Web typecheck and all 8 web test files pass (23 tests).
- Landing typecheck and production build pass.
- `git diff --check` reports no whitespace errors.
