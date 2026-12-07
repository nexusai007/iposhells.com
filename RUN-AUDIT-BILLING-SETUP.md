# Run Audit paid billing integration — isolated preview

This work is isolated on `runaudit-six-stripe-links-no-trial-dec-2026`. It does not change the production branch, Stripe account settings, or Supabase settings.

## Commercial rules

The six existing Stripe Payment Links are the source of truth:

| Package | Monthly | Annual |
|---|---:|---:|
| Core Ops & Controls | US$249 | US$2,490 |
| Finance, Data & Governance | US$699 | US$6,990 |
| Enterprise Suite | US$1,199 | US$11,990 |

Annual prices equal ten monthly payments for twelve months of service. No free trial is offered or created. The 30-day paid pilot remains a separate, qualified-customer arrangement under a written proposal; it is not part of checkout.

## Checkout/account association

- Customer must authenticate with Supabase before checkout.
- The server chooses one of the six fixed Payment Links from the validated package and billing interval.
- The server appends the authenticated Supabase user UUID as Stripe's `client_reference_id`.
- The webhook verifies the Stripe signature, confirms the Payment Link ID, validates the single USD line item amount and recurring interval, verifies the Supabase user, and only then records the subscription.
- The webhook copies the verified account and package mapping onto Stripe subscription metadata for later subscription lifecycle events.
- Checkout return URLs are not used to activate subscriptions.

## Database

Apply the existing migration first:

`supabase/migrations/202611270001_initial_billing.sql`

Then apply the additive migration:

`supabase/migrations/202612070001_package_billing.sql`

The second migration adds package metadata columns and an index. It retains legacy trial columns and status values for compatibility with any historical rows; the updated checkout never creates a trial and the webhook writes both trial fields as NULL.

## Preview environment variables

Configure these only for a protected Vercel preview after the account owner approves connecting the preview:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — server only; never expose in a browser variable
- `STRIPE_SECRET_KEY` — TEST-mode secret for test fixtures/test-mode links only
- `STRIPE_WEBHOOK_SECRET` — signing secret for the preview webhook
- `NEXT_PUBLIC_SITE_URL` — exact protected preview deployment URL

Never commit credentials or copy production secrets into preview. The six supplied live Payment Links must not be used for a test payment. A real payment must not be initiated during preview testing.

## Supabase Auth

For preview testing, set the preview URL as the Supabase Auth Site URL only in a dedicated test project, and add:

`https://YOUR-PREVIEW-DOMAIN/auth/callback`

Do not change the production Supabase Auth URL while testing. Keep email confirmation enabled and configure reliable SMTP delivery before customer launch.

## Stripe webhook

Configure a TEST-mode webhook for the protected preview URL:

`https://YOUR-PREVIEW-DOMAIN/api/stripe/webhook`

Subscribe to:

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`

The six supplied live links remain unchanged. End-to-end payment testing requires test-mode Payment Links/Prices and test keys; do not substitute a live charge.

## Required validation before any production approval

1. Build succeeds on the isolated integration branch.
2. Signup, email confirmation, login, and signout work on preview.
3. All six package/interval combinations resolve to their exact existing Payment Link URL.
4. Each URL receives the signed-in Supabase user's `client_reference_id`.
5. Test-mode webhook rejects invalid signatures and unknown Payment Link IDs.
6. Test-mode webhook rejects a mismatched amount, currency, or billing interval.
7. A valid signed test checkout updates only the matching Supabase account.
8. Subscription lifecycle events update the same account and remain idempotent.
9. A signed-in user can read only their own subscription row.
10. Customer Portal opens for the correct Stripe customer.
11. Cancelled checkout does not create an active paid subscription.
12. No trial is offered, created, or represented in the customer flow.
13. Production site, SEO, logos, styling, pricing, Stripe links, and existing records remain unchanged.

A successful build alone does not prove Stripe or Supabase is configured. Do not call the checkout integration complete until the test-mode webhook and database checks pass.
