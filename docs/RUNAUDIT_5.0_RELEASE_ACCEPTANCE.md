# RunAudit 5.0 — Release Acceptance Matrix

Checkpoint: 2026-12-28. This matrix is evidence-led; a code path or green build does not equal end-to-end certification.

Verified Preview build: `https://iposhells-site-hxg36ofvl-richs-projects-bbfddc43.vercel.app` · deployment `dpl_3Dpo4rdCjWbgQQHPwyRaLjsqwe1p` · commit `cd4a555e8ab7cb633c2f4c88dc4ee8a7fc9fefc3`. Vercel reports READY. GitHub Actions reports 140 tests passed, production build/type validation passed, dependency audit found 0 vulnerabilities, and deployed Preview unauthenticated security probes passed (checkout rejected with 401; unsigned Intuit webhook rejected with 400).

| Area | Current evidence | Status |
|---|---|---|
| Source identity | PR #52 branch `feat/ap-intelligence-vertical-slice-2026-12-23`; exact commit and READY Preview deployment are recorded above; `/workspace` and `/dashboard/command-center` both return HTTP 200; protected workspace APIs return 401 without a session | PASS for Preview identity |
| Public site and commercial boundary | No changes to LIVE Stripe products, six payment links, prices, tax settings, Production Supabase or public marketing-site design | PASS — unchanged |
| TEST schema | 5.0 migrations are present in isolated project `bylzhmpcsyexhibfzcmx`; 11 intelligence tables verified; RLS enabled; customer INSERT denied; append-only evidence/event tables deny service-role UPDATE/DELETE | PASS for schema/security posture |
| Build and Preview | Exact branch commit deployed READY; Command Centre route HTTP 200; protected QuickBooks status endpoint returns 401 without a customer session | PASS for deploy and unauthenticated boundary |
| Currency ledger display | Corrected escaped digit/grouping regex in Executive Command Centre and deployed the fix | PASS for code/build; authenticated UI still requires browser verification |
| Operational Intelligence Graph | Tenant-scoped entities/relationships and source-version links implemented; TEST tables empty pending provider sync | PARTIAL |
| Financial Evidence Ledger | Immutable financial evidence entries and source bridges implemented; no customer evidence entries yet | PARTIAL |
| Improvement Effectiveness | Objectives, interventions, measurements, follow-up and verification foundation implemented; no real customer intervention outcomes | PARTIAL |
| Operational Digital Twin | Time-aware snapshot now reports observed entities, evidenced relationships, freshness and source-version coverage; full operational state model and validated executive health roll-up remain incomplete | NOT CERTIFIED |
| Predictive Early Warning | Evidence-backed overdue, vendor-concentration and stale-source indicators are implemented with five deterministic tests; historical predictive-model validation is not completed | NOT CERTIFIED |
| Governed Automation | Readiness rubric and hard authorization gate implemented; no autonomous execution enabled | PARTIAL |
| Executive workspace | Command Centre and integrated workspace route implemented; role administration and complete executive reporting still require review | PARTIAL |
| QuickBooks OAuth | Free Intuit Developer sandbox company `Sandbox Company US 594a` exists; five OAuth environment entries are scoped to the current Preview branch; callback URL and sandbox environment verified; no successful OAuth callback/token exchange demonstrated | BLOCKED |
| QuickBooks initial sync | Isolated TEST still has zero QuickBooks connections, zero normalized source records and zero completed sync runs | BLOCKED |
| QuickBooks webhooks | Endpoint exists; signed delivery, invalid-signature rejection and replay idempotency not demonstrated | BLOCKED |
| Authentication and email | Signup, confirmation, resend, recovery and fresh-login journey not fully browser/inbox certified on the current Preview | BLOCKED |
| Stripe TEST lifecycle | Hosted checkout, signed event, reconciliation, entitlement, cancellation and renewal not certified end-to-end on current Preview | BLOCKED |
| Upload and private reporting | Existing CSV pipeline remains; hostile/invalid uploads, private PDF ownership and second-tenant denial need current Preview proof | PARTIAL |
| Tenant isolation | RLS posture verified in isolated TEST; full two-tenant API/storage/report/integration adversarial suite not completed | PARTIAL |
| Production release | Production still serves the previous mainline; no 5.0 migration or promotion has been performed | HOLD — do not promote |

## Mandatory release proof

1. Authenticated browser walkthrough on the exact Preview deployment.
2. Two-tenant positive/negative tests for APIs, tables, uploads, source records, evidence and private reports.
3. Free Intuit Sandbox OAuth, secure token storage, initial sync, Vendor master sync, signed webhook acceptance/rejection, replay, refresh and disconnect.
4. Stripe TEST checkout and webhook reconciliation for all package entitlements without changing LIVE products or prices.
5. Signup confirmation, resend, forgot-password, reset and fresh-session verification in a real inbox.
6. Valid, invalid, oversized, malformed and hostile upload fixtures; private PDF download ownership and cross-tenant denial.
7. Early-warning trigger tests with known true/false positives and evidence references; no predictive language until historical performance is measured.
8. Operational Digital Twin freshness, coverage, unknown-state and tenant-isolation tests.
9. Final independent review of build, runtime logs, RLS, secrets scope, accessibility, responsive behavior and rollback plan.

## Release decision

- **BLOCKED:** a mandatory gate fails or has no evidence.
- **PARTIAL:** implementation exists but security, integration or customer proof is incomplete.
- **READY FOR REVIEW:** all isolated TEST and Preview gates pass and a production plan is prepared.
- **CERTIFIED:** independent review of all required evidence passes and explicit production release approval is recorded.

No merge to `main`, Production migration or Production promotion is implied by this matrix.
