# RunAudit 7.0 — Build Package 1 Engineering Contract

Status: Build Package 1 implementation is present on PR #63; release certification remains evidence-gated.
Base: exact PR #63 base branch head at the current review snapshot: `159fa367b0bef86a749b243812b2e92731c733f1` (RunAudit 6.0 branch).
Scope: visitor-first acquisition and activation, tenant-scoped evidence API contract, and the stage-adaptive 10-second dashboard.

This document translates the approved January 2027 RunAudit 7.0 charter into buildable acceptance criteria. It does not claim that any capability is implemented or certified.

## 1. Product and commercial invariants

- Product: **RunAudit 7.0 — AI-Powered Operational Intelligence & Continuous Improvement**.
- Promise: **Find Savings. Improve Operations. Prove Results.**
- Rule: RunAudit does the complex work; customers see simple results.
- Preserve all six existing Stripe SKUs and their current prices, payment links, billing intervals, currency, tax configuration and terms. No new SKU, free plan or trial.
- Preserve the customer-facing `runaudit.io` identity and existing marketing design.
- Production database, Production deployment and LIVE Stripe objects are read-only throughout implementation and isolated certification.
- Never expose a paid feature before its corresponding gate is passed. Feature flags default off for non-certified integrations and expansion capabilities.

## 2. Build Package 1 — required deliverables

### 2.1 Visitor-first purchase and secure activation

Replace the current signed-in-only checkout dependency with a durable purchase-intent state machine.

Required states:
`created -> checkout_open -> payment_confirmed -> awaiting_account_claim -> claimed -> provisioned`.
Terminal/recovery states include `expired`, `payment_failed`, `refunded`, `disputed`, and `claim_review_required`.

Requirements:
- Visitor chooses one of the existing six package/interval choices and supplies an email address before redirecting to Stripe Checkout.
- Server resolves package, interval, Stripe mode, price ID, amount, currency and payment-link configuration from the server-side catalog. Never trust a client-supplied amount, price ID, plan name or entitlement.
- Create a durable `pending_purchases` record before creating the Stripe Checkout Session. Persist the exact Session ID and stable idempotency key. Enforce unique Session ID, one-time purchase reference and safe concurrent retries.
- Bind the purchase to the Stripe Checkout Session and signed webhook evidence, not to a browser redirect or email string.
- Webhook verifies signature and expected mode; retrieves authoritative Session, subscription and line items; verifies paid state, exact approved price, amount, currency, interval, customer and no-trial rule; atomically claims the event and purchase reference.
- Email knowledge alone must never claim a subscription. Account claiming requires a verified Supabase Auth session whose normalized verified email matches the verified Stripe checkout email, plus an unexpired, single-use purchase claim. A random claim secret, if used, is stored only as a cryptographic hash and compared server-side. Never expose a reusable claim token in logs, analytics or URLs beyond a short-lived one-time exchange.
- Do not create an entitlement at webhook time for an unclaimed purchase. Store the paid purchase as awaiting claim, then atomically attach the entitlement to the verified account during claim. Existing customers with an already verified account must be able to claim without creating a duplicate account.
- Prevent account takeover, replay, cross-email claims, claim races, duplicate sessions, webhook replays, session substitution, expired claims and multiple entitlements for one purchase.
- Browser-close recovery: returning to the site can recover the existing purchase by a safe, non-authorizing reference and authenticated/verified claim flow; it must never create a second charge.
- Refund/dispute/cancellation/failed renewal must update entitlement state according to Stripe's authoritative lifecycle. Keep exceptional security disputes eligible for human review; routine provisioning and cancellation remain zero-touch.

### 2.2 Tenant-scoped evidence API

Create one canonical server-side evidence contract for dashboard KPI cards and drill-downs.

Every request must authenticate the user, resolve organization membership and role, enforce entitlement, and constrain every query to the authorized organization. Do not rely on UI hiding or client-provided `org_id`. Use the authenticated server-side identity as the authority.

Every KPI response has exactly one state:
- `verified`: evidence satisfies the relevant verification policy.
- `estimated`: projection with explicit assumptions, coverage, confidence and analysis date; never represented as realized savings.
- `unavailable`: insufficient or unsuitable evidence; no synthetic dollar amount or fabricated delta.

Each KPI must include:
- stable KPI key and display label;
- state and value (value omitted when unavailable);
- currency/unit and reporting period;
- methodology/calculation version;
- source evidence references and source-version identifiers;
- assumptions, coverage/data-quality disclosure, confidence and analyzed-at timestamp;
- authorized drill-down reference.

The drill-down endpoint rechecks membership, RBAC, entitlement and tenant ownership for every evidence/source request. Evidence pointers are opaque identifiers, not direct Storage paths. Private files are delivered only after server authorization with short-lived signed URLs. Return explicit `not_analyzed` / coverage information when evidence is missing.

### 2.3 Stage-adaptive executive dashboard

The first screen must answer within 10 seconds:
1. What was analyzed?
2. What changed or was found?
3. What value is verified versus estimated?
4. What could not be analyzed?
5. What is the single recommended next action?

Stage states:
- `new`: Connect data; clearly state no analysis has yet been performed.
- `first_analysis`: Summarize coverage and lead with the highest-priority evidence-backed opportunity.
- `returning`: Show what changed since the previous completed analysis.
- `established`: Show verified outcomes, estimated opportunities separately, unresolved items and the next action.
- `stable`: Use the exact customer-facing status **Your Operations Remain Stable** and list what was checked and what was not analyzed. Do not invent a finding or savings.

Persona framing is a presentation layer only: CEO (profitability/growth), CFO (verified ROI/controls/audit trail), School Administrator (workload/capacity/budget stewardship). Persona must not change source data, permissions, calculation or KPI state.

## 3. Data model and transaction boundaries

Implementation must inspect and evolve the existing schema rather than create a parallel subscription or tenant system.

Proposed durable purchase record (final names/columns must be reconciled with current migrations before coding):
- immutable purchase ID and unique server-generated reference;
- normalized checkout email (minimize PII and never use as sole authorization);
- package ID, billing interval, approved Payment Link ID and Price ID;
- Stripe Checkout Session ID (unique), Stripe Customer ID and Subscription ID (unique when known);
- status, expected mode, amount/currency snapshot, created/expiry/paid/claimed timestamps;
- claimant user ID, verified-email timestamp/reference, claim-attempt counters and idempotency keys;
- timestamps and append-only security/audit events.

Use database constraints and a single atomic claim operation to prevent two accounts from claiming the same purchase. Do not implement read-then-write as the only concurrency guard. Keep secrets hashed and redact payment/email data from operational logs.

The purchase, webhook event, entitlement and account claim must have explicit retry semantics. A retry after a partial failure must converge to the same state without duplicate subscription rows, duplicate charge or entitlement transfer.

## 4. Required automated test matrix

### Checkout and claim
- all 6 existing package/interval configurations resolve to exact expected TEST prices;
- visitor can initiate checkout without an existing session;
- signed-in user and existing verified account can complete the correct claim path;
- wrong email, unverified email, expired claim, reused claim, replay, race, mismatched Session/price/amount/currency/interval/customer/mode and trial are rejected;
- duplicate/out-of-order webhook events are idempotent;
- browser close/reopen resumes the same purchase; no second Session/charge;
- refund, dispute, cancellation and payment failure cannot leave an invalid active entitlement;
- no account is provisioned by an unsigned event or success-page redirect.

### Tenant evidence and privacy
- two independent customer identities cannot enumerate or retrieve each other's KPI, evidence, source records, exports, PDF or Storage objects;
- non-member, wrong-role, inactive-entitlement and revoked-session requests are denied;
- every drill-down rechecks authorization at the API boundary;
- evidence links resolve only to owned source versions and private objects;
- estimated, verified and unavailable state rules have positive and negative tests.

### Dashboard
- each stage has an explicit empty/loading/error/success state;
- stage is derived from persisted verified data, not a client-controlled flag;
- dashboard values match evidence API payloads;
- stable-state message lists analyzed coverage and exclusions;
- CEO/CFO/School Administrator framing changes copy only, never authorization or calculations;
- one and only one primary next action is presented.

## 5. Release and commercial gates

Build Package 1 is not complete until:
- all six TEST checkout paths complete through the deployed UI;
- webhook-to-purchase reconciliation and account claiming pass;
- no routine human provisioning is required;
- two-customer isolation passes against deployed Preview APIs and private Storage/PDF routes;
- the three KPI states and evidence drill-down pass end-to-end;
- dashboard stage tests and usability review demonstrate the 10-second result;
- exact-head CI, production build, migration rehearsal, backup/restore rehearsal and release-manifest generation pass.

QuickBooks sync/monitoring remains gated until provider-backed sandbox OAuth, import, refresh and signed webhook tests pass. Do not advertise continuous QuickBooks monitoring before that gate. AI Workforce, autonomous financial transactions, large predictive analytics, extra integrations, new SKUs and the full Intelligence Graph remain deferred as specified.

## 6. Release manifest

Generate a machine-readable manifest from the exact candidate commit, not a manually typed claim:

```json
{
  "release_id": "runaudit-7.0-rc1",
  "commit_sha": "<verified-git-sha>",
  "pull_request": "<verified-pr-number>",
  "build_result": "pending",
  "test_evidence_url": "<exact-ci-artifact-uri>",
  "migration_version": "<verified-db-migration-id>",
  "feature_flags": {
    "quickbooks_public_monitoring": false,
    "ai_workforce": false
  },
  "environment": "staging",
  "rollback_ref": "<previous-verified-sha-or-snapshot>"
}
```

The manifest must fail validation if any required field is missing, the commit SHA differs from the deployed commit, a required test is absent/failed, a deferred feature flag is enabled, or the rollback reference is not verified.

## 7. Commercial scale — no SKU changes

The existing six SKUs remain the monetization foundation. $10M ARR is a scale target, not a forecast or guarantee. For orientation, at a constant $1,199 monthly ARPA, $10M ARR requires approximately 695 active customers; at $699, approximately 1,192; at $249, approximately 3,347. Actual blended customer count will depend on plan mix, annual discounts, churn, expansion and collection. Track qualified pipeline, conversion, activation time, time-to-first-value, active connected sources, verified customer outcomes, gross retention, net revenue retention, support load and gross margin before adding complexity.

## 8. Work sequencing and non-negotiable safety

The 6.0 dependency chain remains: PR #52 foundation -> PR #62 executive reporting -> 6.0 Preview certification. This 7.0 branch is stacked on the exact 6.0 head only to isolate Build Package 1; it must not be merged into Production or treated as a replacement for the #52/#62 sequence. Rebase/update its base only after the dependency chain is resolved and all checks are rerun.

Never apply migrations to Production, promote a deployment, alter LIVE Stripe objects, change pricing/tax settings, or enable public integration/AI Workforce flags as part of this build branch. No real card or LIVE charge is authorized.
