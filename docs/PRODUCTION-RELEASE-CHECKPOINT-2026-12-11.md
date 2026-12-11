# Run Audit production release checkpoint — 2026-12-11

This is the canonical release handoff for RunAudit.io. It records the verified state and release gates; it is not evidence that production is live.

## Non-negotiable release constraints

- Preserve the current RunAudit.io public design, logo, colors, layout, video, page copy, and existing brand presentation. Do not redesign.
- Run Audit is separate from NexusLayer.
- Production Supabase is `fgircirgxzwvpydvjzzh` (IPOshells.com organization, main branch, US East/North Virginia). The separate test project is `wblumpgnhrfngsoxbrag`; never use it for production.
- Keep the six existing LIVE Stripe products/prices/payment links. Do not create replacement products/prices/links, add a free account or trial, or change tax settings without explicit approval.
- Do not put secrets in GitHub, this document, pull request text, or chat.
- Do not apply production migrations, merge the release candidate, or deploy production until the release gates below pass.

## Canonical code candidate

- Repository: `nexusai007/iposhells.com` (this is the source repository connected to Vercel project `iposhells-site`; old repo name does not imply public IPOShells branding).
- Pull request: https://github.com/nexusai007/iposhells.com/pull/19
- Branch: `feat/quickbooks-finance-delivery-2026-12-09-v2`
- Candidate commit before this checkpoint: `0643b79d33bc1db3dc880ac614fca7510ae89645`
- PR #19 is open and Draft. Keep it Draft until the Preview E2E and production access gates pass.
- Reported automated validation on the candidate: 49/49 tests passed; TypeScript/build checks passed; dependency audit reported zero vulnerabilities. A documentation-only commit updates this checkpoint and should trigger CI again.

## Intended first paid customer journey

1. Visitor creates an account and verifies/signs in.
2. Visitor selects one of the existing paid packages.
3. Server creates an idempotent Stripe Checkout Session using only the approved existing Price ID; no trial.
4. Stripe sends a signed event to the deployed webhook; server verifies signature and LIVE/TEST mode and reconciles subscription state.
5. Supabase subscription entitlement activates only after verified webhook processing.
6. Authenticated customer opens a tenant-isolated private workspace.
7. Paid customer uploads a CSV; server validates size/shape and screens deterministic data-quality/exception rules.
8. Findings and recommendations persist against the authenticated tenant; an executive PDF is generated and stored privately.
9. Customer downloads the PDF through an authenticated, tenant-checked route.
10. Recurring CSV screening is scheduled every seven days, using a 15-minute Vercel Cron poll, database leases, subscription checks, and stale-upload recovery.
11. Cancellation, renewal, payment failure, and subscription lifecycle events reconcile access correctly.

The current product scope for initial release is CSV screening and private PDF reporting. QuickBooks integration foundations are not launch-ready: customer-facing connection and full sandbox-to-report E2E are incomplete. Do not represent QuickBooks or other unverified integrations as live.

No provider-backed transactional email dispatcher is currently verified; reports are delivered through the authenticated workspace/download flow.

## Verified external account state at checkpoint

### Supabase

- Production project ref: `fgircirgxzwvpydvjzzh`; owner dashboard reported Healthy, main branch, US East (North Virginia).
- Connected Supabase integration lists only test project `wblumpgnhrfngsoxbrag`; production calls return permission denied.
- Production dashboard reported no backups. Establish a verified backup/recovery point before production schema/data changes.
- Do not apply migrations to the test project as a substitute for production.

### Vercel

- Project: `richs-projects-bbfddc43/iposhells-site`.
- Project overview reported Hobby plan.
- Current Production Visit was `www.iposhells.com`; `runaudit.io` and `www.runaudit.io` were attached/verified but not selected as canonical Production Visit.
- Production environment view exposed only `STRIPE_WEBHOOK_SECRET`; the correct value/mode is not verifiable in read-only view. Required production values still need owner verification/configuration: `NEXT_PUBLIC_SITE_URL`, production Supabase URL and publishable key, server-only Supabase service-role key, LIVE `STRIPE_SECRET_KEY`, `STRIPE_EXPECTED_MODE=live`, LIVE webhook signing secret, and `CRON_SECRET`.
- Preview must use separate TEST Stripe and test Supabase credentials and a TEST webhook secret. Never reuse LIVE credentials in Preview.
- Browser connector is read-only in Chat mode; no Vercel settings were changed.

### Stripe

- Account context: `acct_1UiMUSPe8sXlte1v`.
- Six existing LIVE payment links remain active; no products, prices, links, secrets, tax settings, or webhooks were changed.
- LIVE webhook endpoint list returned empty.
- One TEST webhook exists: `we_1UkYgtPe8sXlte1v1CgB9v7q`; it points to an obsolete Preview deployment URL and must be updated only after a current Preview deployment and TEST env are ready.
- Do not create the LIVE webhook until the production webhook route is deployed, reachable on the canonical domain, and its signing secret can be securely installed in Vercel Production.

## Release gates — execute in this order

1. Owner upgrades the connected Vercel team to a suitable commercial plan (Vercel Pro is required for the current 15-minute cron requirement), then sets `runaudit.io` as canonical Production domain and explicitly decides legacy IPOshells domain redirects/detachment.
2. Owner reconnects Supabase integration under the account/org that owns IPOshells.com and grants access to production project `fgircirgxzwvpydvjzzh`.
3. Establish and verify production backup/recovery. Inspect production migrations, schema, RLS, Auth, Storage, Vault/secrets, Cron, and advisories before applying any migration.
4. Configure separate TEST Preview and LIVE Production variables in Vercel. Confirm no secrets are exposed to client-side bundles or logs.
5. Deploy PR #19 to Preview only. Update the TEST webhook to the exact current Preview `/api/stripe/webhook` URL and verify the complete required Stripe event set and signature/mode checks.
6. Run hosted TEST E2E: signup/email verification/login; package selection; Checkout; signed webhook; subscription activation; CSV upload; findings/recommendations; private PDF generation/download; tenant isolation; renewal; cancellation; failed payment; retry/idempotency; recurring job; stale-upload recovery.
7. Fix all Preview defects and rerun CI + hosted E2E. Confirm the live catalog IDs and amounts still match the approved existing catalog.
8. Only after all preceding gates pass: create LIVE webhook at `https://runaudit.io/api/stripe/webhook`, install its signing secret securely in Vercel Production, merge PR #19 using the approved merge policy, deploy Production, and verify the actual canonical-domain customer journey with controlled live checks.
9. Post-release verify subscription lifecycle, private storage isolation, cron execution, logs/alerts, rollback, and report delivery.

## Current release decision

**NOT READY FOR LIVE CUTOVER.** Automated candidate checks passed, but production Supabase integration access/backups, Vercel commercial plan/domain/environment, LIVE webhook, and hosted customer-journey E2E are still unverified or blocked. No production merge/deploy has been performed.

## Useful owner links

- PR #19: https://github.com/nexusai007/iposhells.com/pull/19
- Vercel project: https://vercel.com/richs-projects-bbfddc43/iposhells-site
- Vercel domains: https://vercel.com/richs-projects-bbfddc43/iposhells-site/settings/domains
- Vercel environment variables: https://vercel.com/richs-projects-bbfddc43/iposhells-site/settings/environment-variables
- Production Supabase: https://supabase.com/dashboard/project/fgircirgxzwvpydvjzzh
