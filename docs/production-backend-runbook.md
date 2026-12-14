# Run Audit production backend runbook

This runbook covers backend operations only. Do not change the public website design, page styling, brand assets, or marketing copy as part of the release.

## Required hosting

Run Audit accepts paid subscriptions. Vercel Hobby is restricted to personal/non-commercial use, so production must use Vercel Pro/Enterprise or a commercially permitted alternative host before accepting live customers. The integration worker runs every five minutes and must be scheduled independently of Vercel Hobby cron limits.

## Production environment variables

Set these in the production hosting environment only. Never commit actual values.

- \`NEXT_PUBLIC_SITE_URL=https://runaudit.io\`
- \`NEXT_PUBLIC_SUPABASE_URL\`
- \`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY\`
- \`SUPABASE_SERVICE_ROLE_KEY\` (server only; never prefix with NEXT_PUBLIC)
- \`STRIPE_SECRET_KEY\` (LIVE restricted key with the minimum required permissions)
- \`STRIPE_EXPECTED_MODE=live\`
- \`STRIPE_WEBHOOK_SECRET\` (LIVE endpoint signing secret)
- \`CRON_SECRET\` (high-entropy random bearer secret)
- \`INTUIT_CLIENT_ID\`
- \`INTUIT_CLIENT_SECRET\`
- \`INTUIT_REDIRECT_URI=https://runaudit.io/api/integrations/quickbooks/callback\`
- \`INTUIT_ENVIRONMENT=production\`
- \`INTUIT_WEBHOOK_VERIFIER_TOKEN\`

Preview must use separate Stripe TEST credentials, TEST webhook signing secret, and Intuit sandbox OAuth credentials. Do not mix TEST and LIVE secrets.

## Supabase Vault worker secrets

Before applying \`202612090002_schedule_integration_worker.sql\`, add these secrets in the confirmed Run Audit production Supabase project's Vault:

- Name: \`runaudit_worker_url\`
- Value: \`https://runaudit.io/api/cron/integrations\`
- Name: \`runaudit_worker_secret\`
- Value: exactly the same random value as production \`CRON_SECRET\`

Then apply the worker-schedule migration. It enables \`pg_cron\` and \`pg_net\`, validates that both Vault secrets exist, and schedules the worker every five minutes. Check \`cron.job\`, \`cron.job_run_details\`, and \`net._http_response\` to confirm successful invocation.

## Stripe LIVE webhook

Create exactly one LIVE endpoint after the production host, DNS, environment variables, and webhook handler are verified:

- URL: \`https://runaudit.io/api/stripe/webhook\`
- Subscribe to the event types listed in the current checked-in webhook handler's event sets, including checkout completion/async success, checkout expiration/async failure, subscription lifecycle, invoice paid/payment failed, dispute created, charge refunded, and early fraud warning.
- Copy the endpoint's \`whsec_\` signing secret directly into production \`STRIPE_WEBHOOK_SECRET\`.
- Never use the TEST endpoint's secret in LIVE or vice versa.

## Release gates

1. Confirm the production Supabase project ID with the deployment's configured Supabase URL. Do not apply migrations to a project identified as disposable/test.
2. Apply all checked-in migrations in order, including the Stripe risk event and worker scheduler migrations.
3. Verify Supabase Auth email/redirect configuration and outbound email delivery.
4. Verify the six approved LIVE Stripe package/interval mappings still match the intended catalogue. Do not change their prices or payment links without approval.
5. Verify checkout idempotency, signed webhook activation, account entitlement, authenticated report delivery, and cancellation/retry paths in a Stripe test environment.
6. QuickBooks is not a customer-ready feature in this release candidate: before enabling it, add the customer-facing connect/disconnect and status flow, then verify OAuth using Intuit sandbox, initial sync, incremental sync, webhook enqueue, worker retries, report generation, and tenant isolation.
7. Confirm all GitHub Actions tests/build/security checks and Vercel Preview checks pass.
8. Confirm the commercial hosting plan, production secrets, LIVE webhook and scheduler are active before go-live.
9. If customer email notifications are required, configure a transactional email provider and implement/verify the outbox dispatcher. The current candidate delivers CSV reports through the authenticated workspace and download endpoint; it does not send automated report emails.

## Product scope

The currently customer-accessible workflow is CSV data screening and private PDF report delivery through the authenticated workspace. QuickBooks sync/audit backend code exists but lacks a customer-facing connection flow and is not launch-ready. The analytics are deterministic screening tools, not a statutory audit, assurance engagement, compliance certification, or legal/accounting opinion. Only workflows with implemented handlers, customer access paths, and server-side entitlement checks should be represented as active paid automations.

## Scheduled CSV optimization

The initial paid workspace schedules a repeat CSV screening seven days after the customer's first successful upload. Vercel Cron invokes GET /api/cron/optimization every 15 minutes. The route requires the same production CRON_SECRET configured in Vercel and checks the customer's subscription before processing. It uses the database lease functions from migration 013 so overlapping invocations cannot process the same tenant concurrently. Failed work is retried after 15 minutes; a non-active subscription pauses the schedule.

Do not enable this schedule until the Vercel project is on a commercial plan, CRON_SECRET is installed in Production, and the CSV workspace migration and lease functions have been applied and verified in the correct production Supabase project.
CSV upload recovery: each in-flight asset records processing_started_at. The optimization cron examines one stale processing asset per invocation after the 15-minute threshold, verifies its private source object, reuses an already-completed audit if present, and otherwise cleans up an interrupted running audit before retrying. It never exposes the storage object publicly. This recovery requires migration 014 and the optimization lease migration to be applied before enabling the worker.