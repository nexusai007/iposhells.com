# RunAudit backend customer-journey certification

## Release policy

This branch is a non-production engineering workstream. It does not change live Stripe links, prices, production environment variables, production database state, or public-site design. Do not merge until the mandatory gates below have executable evidence from the isolated TEST Supabase project and Stripe TEST mode.

## Required environment separation

- TEST application deployment: TEST Supabase project `bylzhmpcsyexhibfzcmx` and Stripe TEST credentials only.
- Production: Supabase `fgircirgxzwvpydvjzzh` and Stripe LIVE remain unchanged during certification.
- Never copy production service-role credentials or LIVE Stripe secrets into Preview.
- No real customer records or LIVE charges in test fixtures.

## P0 — checkout, identity, payment and entitlement

- [ ] Checkout rejects unauthenticated requests.
- [ ] Only the approved three package IDs and monthly/yearly intervals are accepted.
- [ ] Server verifies the configured Payment Link, exact Price ID, amount, currency, interval, active state and no-trial policy.
- [ ] Checkout completion cannot grant access without server-side Stripe verification.
- [ ] Signup-before-webhook and webhook-before-signup both reconcile to exactly one user/tenant/subscription.
- [ ] Checkout success-page refresh and retry are idempotent.
- [ ] A delayed webhook is recoverable without a second charge.
- [ ] Duplicate webhook delivery and concurrent delivery produce one entitlement transition.
- [ ] Out-of-order subscription and invoice events converge to Stripe's current state.
- [ ] Past-due, payment-failed, canceled, refunded and disputed states follow documented entitlement policy.
- [ ] A customer with an existing subscription cannot accidentally create a second subscription.

## P1 — first upload and report

- [ ] Upload requires authenticated identity and active, package-authorized entitlement.
- [ ] CSV-only, byte, row and column limits are enforced before expensive processing.
- [ ] Malformed, oversized, empty, invalid-encoding and adversarial CSVs fail safely.
- [ ] Upload, audit run, findings, recommendations and report are idempotently associated.
- [ ] A retry after timeout does not create duplicate reports or orphaned assets.
- [ ] Source file remains intact; normalized output is separate and traceable.
- [ ] PDF is private; only its owning tenant can retrieve it.
- [ ] Cross-user and cross-tenant report/storage access is denied.
- [ ] Report-ready email is delivered once, with safe retry and no sensitive attachment leakage.
- [ ] Partial failures have a customer-safe recovery path and do not require support intervention.

## P2 — durable execution and operational recovery

- [ ] Long-running uploads use durable queued work, not a request-lifetime-only execution path.
- [ ] Worker claims are atomic; leases expire safely; retries are bounded and exponential.
- [ ] Exhausted jobs enter a dead-letter/review state with traceable reason.
- [ ] Duplicate jobs and worker restarts do not duplicate side effects.
- [ ] Scheduled optimization work is durable and observable.
- [ ] Health checks expose backlog, oldest job age, retry count and failures without exposing secrets.

## P3 — Free Proof of Value

- [ ] Company-level single entitlement; alternate emails cannot claim again for the same company.
- [ ] Verified business identity and documented exception path for public email domains.
- [ ] Enforced one CSV, 500 rows, 50 columns, 5 MB; no subscription, card, paid workflow or reruns.
- [ ] Concurrent claims are prevented by a database uniqueness constraint and atomic transaction.
- [ ] One private sample report is delivered with clear limitations.
- [ ] Abuse controls, rate limits, audit events and customer-safe recovery are tested.
- [ ] Retention/deletion policy is published and an automated cleanup job is tested end to end.
- [ ] Claim, upload, processing, report delivery and upgrade CTA are all functional before public promotion.

## P4 — value, evidence and customer success

- [ ] Findings and recommendations distinguish potential opportunity from verified benefit.
- [ ] Value ledger is append-only, supports corrections/reversals and prevents duplicate attribution.
- [ ] Time released, potential savings and verified financial benefit remain separate measures.
- [ ] Verified benefit requires source evidence, period, currency/FX provenance, implementation cost and approval.
- [ ] Customer value statement can be regenerated deterministically from ledger entries.
- [ ] Customer health and retention actions are evidence-based and auditable.
- [ ] No automated payments, bank changes, ERP writebacks or other sensitive actions.

## P5 — tenant security, privacy and resilience

- [ ] Every customer-owned table and storage object has a verified tenant access path.
- [ ] Server-only tables have explicit grants and no client-accessible policy path.
- [ ] RLS tests cover anon, authenticated owner, authenticated non-owner and service role.
- [ ] Integration tokens are encrypted and never returned to clients or logged.
- [ ] Export/deletion and retention behavior are tested.
- [ ] Backup and restore rehearsal covers database data, Auth and Storage; Git history alone is not treated as a complete backup.
- [ ] Security advisor findings are triaged; leaked-password protection is enabled before public signup certification.

## Mandatory certification evidence

For each gate, retain the exact TEST project ref, deployment URL/commit, test run ID, Stripe TEST event/session IDs, Supabase rows/storage evidence, expected and actual result, and timestamp. Redact all credentials and personal data.

A unit test or successful build is not an end-to-end certification. A gate remains NOT TESTED until the corresponding deployed flow is exercised. Any failed mandatory test blocks merge and production release.
