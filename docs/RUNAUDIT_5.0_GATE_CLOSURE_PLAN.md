# RunAudit 5.0 release gate closure

Updated: 2026-12-30
Release decision: HOLD — do not merge or promote until every mandatory gate has evidence.

## Gate 1 — Guest checkout and post-payment account claim
Status: NOT IMPLEMENTED / NOT CERTIFIED.
Required customer journey: visitor selects a package, pays in Stripe Checkout, then creates/verifies an account and securely claims exactly the paid subscription. The current checkout route requires a signed-in Supabase user and writes a user-bound pending checkout before Stripe. Do not describe this as the agreed guest-first journey.
Closure requirements:
- Add a durable, high-entropy, single-use checkout intent that is not bound to a pre-existing user.
- Store only a hash of the claim secret; enforce expiry, one-time use, package/price/session/account binding, and replay protection.
- On verified payment, require email ownership verification before attaching entitlement to the new/existing account.
- Prevent account enumeration, duplicate subscriptions, cross-tenant claims, and claim of a session with mismatched price, currency, amount, interval, customer email, or metadata.
- Test completed, abandoned, expired, duplicate, concurrent, mismatched and refunded sessions.
No LIVE charge or production data mutation is permitted during implementation.

## Gate 2 — Six hosted Stripe TEST payment journeys
Status: WEBHOOK LIFECYCLE PROBES PASS; HOSTED CHECKOUT COMPLETIONS NOT DONE.
The six approved TEST sessions were created but left unpaid. Run one actual TEST card completion for each package/interval only after the account-claim flow is ready. Verify webhook delivery, idempotent entitlement creation, account binding, invoice, cancellation and renewal/failure handling. Preserve the six existing LIVE payment links, prices, taxes and terms.

## Gate 3 — QuickBooks Sandbox provider-backed OAuth and sync
Status: ADAPTER/SYNTHETIC TESTS PASS; REAL PROVIDER AUTH NOT DONE.
Preview branch lacks a usable Intuit Sandbox Client ID and Client Secret. Set them securely in Vercel Preview environment settings for this feature branch; do not paste credentials into chat or source control. Then test real OAuth consent, token exchange and Vault storage, initial sync, pagination, refresh, signed webhook verification, replay handling and disconnect. No paid QuickBooks plan or card is needed. Production Intuit credentials remain a separate go-live configuration gate.

## Gate 4 — Authenticated two-customer data isolation and private report delivery
Status: AUTOMATED TENANT PROBES PASS; DEPLOYED CUSTOMER JOURNEY NOT PROVEN.
Use two separately authenticated TEST accounts. Upload distinct customer data to each, generate reports, retrieve each private PDF using its authenticated account, and attempt cross-tenant asset/report IDs. Verify denial without leaking filenames, metadata, object keys or report content. Include expired sessions and signed URL expiry. Do not use real customer data.

## Gate 5 — Backup and restore scope
Status: PUBLIC DATABASE RESTORE REHEARSAL PASS; FULL PROJECT RECOVERY NOT CERTIFIED.
The rehearsal restored 23 public tables and 90 rows. It does not prove recovery of Supabase Auth identities, Storage objects, Vault secrets or provider-managed configuration. Document recoverable vs non-recoverable items, retention, key custody and restore order; perform a disposable full-scope rehearsal where platform capabilities permit. Never claim full-project recovery from the public-schema rehearsal alone.

## Gate 6 — Password security and email/authentication
Status: PASSWORD RECOVERY ROUTING TESTS PASS; REAL DELIVERY/CLICK NOT PROVEN.
Password recovery must always land on the dedicated reset form on the canonical RunAudit domain; invalid/expired links return to recovery retry, never the marketing homepage. Verify real email delivery and click-through using an authorized TEST mailbox. Supabase leaked-password protection is unavailable on the current Free plan; record this as an explicit accepted limitation or obtain separate authorization for a paid-plan change. Do not silently upgrade.

## Gate 7 — Merge, exact-head CI, migration and production release
Status: BLOCKED.
PR #52 is currently mergeable and the feature branch was reconciled with main, but it remains Draft. A later pricing CTA correction is being validated on the feature branch. Require all Actions to pass on the exact final head (full tests, focused 5.0 suite, production build/type checks, dependency audit and security probes). Recheck production migration preflight, backup and rollback plan. Do not merge, apply Production migrations, or deploy until all external/customer gates are closed and explicit release approval is given.

## External prerequisites — no secret values in chat
- Intuit Sandbox Client ID and Client Secret configured in the correct Vercel Preview branch environment.
- Authorized TEST mailbox for email delivery/click verification.
- Two disposable authenticated TEST accounts.
- A human-controlled Stripe TEST card completion step, if no supported automation is available.
- Explicit decision on the Free-plan leaked-password-protection limitation.

## Non-negotiable safety boundaries
- Do not modify LIVE Stripe links, prices, tax configuration, subscriptions or charge a real card.
- Do not apply 5.0 migrations to Production before certification and explicit release approval.
- Do not modify the legacy Supabase test project.
- Do not claim a test passed unless the exact deployed build, test account, event/session IDs and results are recorded.


## Verification update — 2026-12-30, 14:47 UTC

- Feature branch was reconciled with latest `main`. The only file changed on main since the merge base was `app/auth/forgot-password/page.tsx`; its canonical-domain behavior was retained while preserving the 5.0 PKCE callback and invalid-link retry flow.
- PR #52 now reports mergeable; branch comparison is ahead 300 / behind 0. It remains Draft because external/customer gates are open.
- Exact PR head `26b7ac56a7c45fb71de6b7de677c9736f6e3a433` passed all four GitHub Actions workflows: backend certification, production CI, build, and integration validation.
- Backend certification recorded 207 full regression tests and 158 focused 5.0 tests, all passing; production build and TypeScript validation passed; dependency audit reported 0 vulnerabilities.
- The protected Preview API security probe ran through the deployment protection bypass and returned HTTP 401 for unauthenticated checkout and HTTP 400 for an unsigned Stripe webhook. This proves the unauthenticated guards on those two endpoints only; it does not prove authenticated customer journeys.
- The exact-head Vercel Preview deployment `dpl_8WUVUCUKULhjBPJ2dLGhrmBNQ6ZX` reached READY. Its checked error/fatal runtime log window returned no entries.
- The protected stable Preview alias was re-assigned and verified to point to this exact READY deployment.
- Intuit Preview Client ID, Client Secret and webhook verifier token were checked by presence only (secret values were not exposed); all three are empty. Real QuickBooks OAuth cannot proceed until valid sandbox credentials are securely populated in the correct Preview branch.
- Remaining customer/provider gates are unchanged: guest checkout and post-payment account claim; six hosted TEST payments; real QuickBooks OAuth/sync/webhook; authenticated two-customer upload/private PDF ownership; full Auth/Storage/Vault recovery; real mailbox password-recovery delivery/click; and the Free-plan leaked-password-protection limitation.
- No LIVE Stripe catalog/settings/charge, Production database migration/data write, or Production deployment was performed.


## Verification update — 2026-12-30, follow-up review

- Re-read the actual checkout, webhook, reconciliation, pricing and catalog implementations rather than relying only on the earlier gate summary.
- Confirmed a material journey mismatch: `app/api/stripe/checkout/route.ts` returns HTTP 401 unless a Supabase user is already authenticated, and `app/checkout/page.tsx` redirects unauthenticated visitors to sign-in before payment. This is not the agreed visitor → pay → create/verify account journey. The current `pending_checkouts` schema requires `user_id NOT NULL`, so changing only the UI would be unsafe; a proper single-use guest-intent and verified account-claim design is required. No partial guest-checkout bypass was added.
- Confirmed webhook and reconciliation currently depend on the pre-bound authenticated user and check the pending reference, package, interval, configured price, currency, amount, subscription status and Stripe customer linkage. These protections must be preserved and extended—not weakened—when guest claims are implemented.
- Fixed a customer-facing pricing mismatch: the plan-card CTAs previously described ROI/opportunity calculation while linking directly to checkout. They now accurately say “Choose Enterprise Suite” or “Choose [package]”.
- Six hosted TEST payments remain uncompleted; QuickBooks Sandbox provider credentials remain absent; deployed two-customer isolation, real mailbox click-through, and full Auth/Storage/Vault recovery remain unproven. Supabase leaked-password protection remains unavailable on the current Free plan.
- Production migration inventory was rechecked: Production remains on the pre-5.0 migration set, while the isolated TEST project contains the additional operational-intelligence migrations. No Production migration or data write was made.
- Do not mark any external or deployed end-to-end gate complete based on unit tests, synthetic tests, or unauthenticated HTTP probes.
