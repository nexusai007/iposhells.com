# Run Audit paid billing integration — preview setup

This integration is isolated on `runaudit-backend-integration-review`. It does not change production, Stripe settings, or Supabase settings.

## Commercial rules implemented

- Core Ops & Controls: US$249 monthly or US$2,490 annually.
- Finance, Data & Governance: US$699 monthly or US$6,990 annually.
- Enterprise Suite: US$1,199 monthly or US$11,990 annually.
- Annual prices equal 10 monthly payments for 12 months of service.
- No free trial. Stripe Checkout collects a payment method and starts the paid subscription immediately.
- A 30-day paid pilot is handled separately under a written proposal. Pilot fees may be credited toward an annual subscription only under the agreed proposal terms; this is not automated in checkout.

## Database

Apply the existing migration first:

`supabase/migrations/202611270001_initial_billing.sql`

Then apply the additive migration:

`supabase/migrations/202612070001_package_billing.sql`

The second migration only adds package metadata columns and an index. It deliberately retains legacy subscription and webhook columns so existing records are not discarded.

## Preview environment variables

Set these only on an isolated Vercel preview environment after the account owner has approved connecting the preview:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — server only, never expose in a browser variable
- `STRIPE_SECRET_KEY` — Stripe TEST secret only
- `STRIPE_WEBHOOK_SECRET` — signing secret for the preview webhook
- `NEXT_PUBLIC_SITE_URL` — exact preview deployment URL

Do not commit credentials. Do not copy production credentials into preview.

## Supabase Auth

Set the preview URL as the Supabase Auth Site URL while testing and add:

- `https://YOUR-PREVIEW-DOMAIN/auth/callback`

Keep email confirmation enabled and configure reliable SMTP delivery before customer launch.

## Stripe TEST mode

Create a TEST-mode webhook for the preview URL:

`https://YOUR-PREVIEW-DOMAIN/api/stripe/webhook`

Subscribe to:

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`

Enable the Stripe Customer Portal in TEST mode and configure its allowed actions. Do not use live keys or the production webhook during preview testing.

## Required validation before any production approval

1. Build succeeds on the integration branch.
2. Signup, email confirmation, login, and signout work on preview.
3. Each of the three packages displays the correct monthly and annual price.
4. Monthly checkout charges the published monthly price immediately.
5. Annual checkout charges the published annual price immediately.
6. No checkout path creates a trial or displays a free-trial claim.
7. Stripe webhook creates/updates the correct Supabase subscription row.
8. Webhook retries are idempotent.
9. A signed-in user can read only their own subscription row.
10. Customer Portal opens for the correct Stripe customer.
11. Cancelled/failed checkout does not create an active paid subscription.
12. Existing production website, SEO, logos, styling, pricing copy and backend records remain untouched.

A successful build alone does not prove Stripe or Supabase is configured. Account credentials, database migration execution, webhook delivery, and real payment tests must be separately verified in TEST mode before considering production.
