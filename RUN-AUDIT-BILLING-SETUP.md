# Run Audit paid billing integration — production release candidate

This integration is isolated on `runaudit-production-hardening-2026-12-09`. It preserves the six existing LIVE Stripe Payment Links, their products, prices, and no-trial commercial terms. The production `main` branch is not changed by this work.

## Commercial rules

The six LIVE Stripe Payment Links are the source of truth:

| Package | Monthly | Annual |
|---|---:|---:|
| Core Ops & Controls | US$249 | US$2,490 |
| Finance, Data & Governance | US$699 | US$6,990 |
| Enterprise Suite | US$1,199 | US$11,990 |

Annual prices equal ten monthly payments for twelve months of service. No free trial is offered or created. The 30-day paid pilot remains a separate, qualified-customer arrangement under a written proposal; it is not part of checkout.

## Mode separation

The server selects the matching six-link catalog from the Stripe secret-key prefix and requires an explicit `STRIPE_EXPECTED_MODE` value:

- Preview: `STRIPE_EXPECTED_MODE=test`, TEST `STRIPE_SECRET_KEY`, TEST `STRIPE_WEBHOOK_SECRET`, and the Run Audit Supabase project.
- Production: `STRIPE_EXPECTED_MODE=live`, LIVE `STRIPE_SECRET_KEY`, LIVE `STRIPE_WEBHOOK_SECRET`, and the Run Audit Supabase project.

A mode mismatch fails closed. Test credentials can never select live Payment Links; live credentials can never select test Payment Links. Do not copy a TEST webhook secret into Production or a LIVE secret into Preview.

## Checkout/account association

- The customer must authenticate with Supabase before checkout.
- The server selects one of the six fixed Payment Links from the validated package and billing interval.
- A server-generated random `client_reference_id` binds the payment to the authenticated Supabase user. The Supabase user UUID is never exposed in a customer-editable Stripe URL.
- `pending_checkouts` records the required `request_key` and exact `price_id` as well as the Payment Link, package, interval, user and expiry.
- The webhook verifies the Stripe signature, expected mode, Payment Link ID, price ID, currency, amount, recurring interval, no-trial configuration, and the Supabase user before recording a subscription.
- The webhook writes verified account/package metadata to the Stripe subscription so later lifecycle events can be reconciled even when Stripe delivers events out of order.
- Checkout redirects do not activate accounts. Only a valid signed Stripe event can activate or change subscription status.
- The account page waits for webhook confirmation after a successful checkout and warns the customer not to pay again while confirmation is pending.

## Database and webhook processing

The connected Run Audit Supabase database already contains the required billing schema, including `request_key`, `price_id`, webhook processing state, and the `claim_stripe_webhook_event` function. The function is restricted to `service_role` and provides atomic claims, duplicate detection, stale-claim recovery and failed-event retry.

The repository migrations now include the required pending-checkout fields and webhook claim function so a new database can build the same billing foundation. The connected database has additional customer-automation and integration migrations that were applied separately and still need to be reconciled into source control before a full database rebuild is considered reproducible.

The connected database also contains an `automation_outbox` table and secure claim/complete/fail functions, but this project currently has no deployed Supabase Edge Functions and no `pg_cron` scheduler. Therefore there is no active outbox dispatcher for post-payment emails or other queued notifications. The account page provides in-app subscription and package instructions; do not claim a welcome email is sent until an email provider and worker are configured. Supabase Auth confirmation-email delivery and the allowed redirect URLs also remain to be verified.

## Required Vercel environment variables

Set these separately by environment on the `iposhells-site` Vercel project:

| Variable | Preview | Production |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Run Audit Supabase URL | Same Run Audit Supabase URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Run Audit publishable key | Same Run Audit publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Run Audit service-role secret | Same Run Audit service-role secret |
| `STRIPE_EXPECTED_MODE` | `test` | `live` |
| `STRIPE_SECRET_KEY` | Stripe TEST secret | Stripe LIVE secret |
| `STRIPE_WEBHOOK_SECRET` | TEST endpoint signing secret | LIVE endpoint signing secret |
| `NEXT_PUBLIC_SITE_URL` | Exact protected preview origin | `https://runaudit.io` |

The code also accepts the legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` as a fallback. Never expose the service-role key through a `NEXT_PUBLIC_` variable. Never commit real credentials.

## Webhook events

The application handles:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.expired`
- `checkout.session.async_payment_failed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `customer.subscription.paused`
- `customer.subscription.resumed`
- `customer.subscription.collection_paused`
- `customer.subscription.collection_resumed`
- `customer.subscription.pending_update_applied`
- `customer.subscription.pending_update_expired`

Create distinct TEST and LIVE endpoints pointing to the corresponding deployed Run Audit webhook URL. Each endpoint must have its own signing secret saved in the matching Vercel environment. The currently discovered TEST endpoint targets the obsolete preview branch; no LIVE endpoint was found.

## Validation before production release

1. CI resolves and creates the lockfile, installs from it, runs the billing mapping tests, and completes the production build.
2. All six TEST and all six LIVE package/interval mappings resolve to the exact Stripe Payment Link and Price IDs verified in the connected account.
3. Signup, email confirmation, login and signout work with the configured Supabase Auth redirect URL and outbound email delivery.
4. A signed-in customer can create a pending checkout with non-null `request_key` and `price_id`.
5. TEST webhook rejects invalid signatures, unknown Payment Links, wrong mode, mismatched prices, amounts, currency, intervals and expired references.
6. A valid signed TEST checkout activates only the matching Supabase user.
7. Duplicate and out-of-order subscription lifecycle events remain idempotent and reconcile to the latest Stripe subscription state.
8. A signed-in customer sees the activated plan and can open the Stripe Customer Portal.
9. Cancellations and failed-payment status changes are reflected in the account record.
10. No trial is offered, created, or represented in checkout.
11. Existing LIVE Payment Link URLs, products and prices remain unchanged.
12. Production environment variables and distinct LIVE webhook signing secret are verified before the release is merged/deployed.

A successful build or a direct Stripe test payment alone does not prove the complete customer journey. Do not mark the release live until signed webhook delivery and Supabase account activation are verified.
