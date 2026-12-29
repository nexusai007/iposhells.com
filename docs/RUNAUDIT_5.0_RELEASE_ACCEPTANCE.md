# RunAudit 5.0 — Release Acceptance Matrix

Checkpoint: 2026-12-29. This matrix is evidence-led; a code path or green build does not equal end-to-end certification.

Latest Preview build: `https://iposhells-site-lxu1eijvo-richs-projects-bbfddc43.vercel.app` · deployment `dpl_FEMqRNyijQuiMJFSUuwwvFPfVjqB` · commit `4fb6dcdbae9cfdbb0ec4d082fe545982ae470e1b`. Vercel reports READY. Four GitHub Actions workflows for the current PR validation cycle completed successfully. The backend suite reports 143 tests passed, 0 failed, across 24 suites; production build and TypeScript validation passed; dependency audit found 0 vulnerabilities. Preview routes `/workspace` and `/dashboard/command-center` return HTTP 200; the unauthenticated QuickBooks status API correctly returns HTTP 401. Unauthenticated checkout and unsigned webhook probes passed in the certification workflow.

| Area | Current evidence | Status |
|---|---|---|
| Source identity | PR #52 branch `feat/ap-intelligence-vertical-slice-2026-12-23`; exact commit and READY Preview deployment are recorded above | PASS for Preview identity |
| Public site and commercial boundary | No changes to LIVE Stripe products, six payment links, prices, tax settings, Production Supabase or public marketing-site design during this 5.0 Preview work | PASS — unchanged |
| TEST environment | Preview points to isolated TEST Supabase project `bylzhmpcsyexhibfzcmx`; Intuit environment is explicitly `sandbox`; no Production migration or promotion performed | PASS for environment separation |
| Build and Preview | Latest deployment READY; Command Centre and workspace routes HTTP 200; unauthenticated protected QuickBooks status endpoint HTTP 401 | PASS for deploy and basic boundary |
| Automated regression | 143 tests passed, 0 failed, 24 suites; production build and TypeScript pass; dependency audit 0 vulnerabilities; four PR workflows success | PASS for automated checks |
| Operational Intelligence Graph | Tenant-scoped entities/relationships and source-version links implemented; no provider source data currently imported in TEST | PARTIAL |
| Financial Evidence Ledger | Immutable financial evidence entries and source bridges implemented; no customer evidence entries yet | PARTIAL |
| Improvement Effectiveness | Objectives, interventions, measurements, follow-up and verification foundation implemented; no real customer intervention outcomes | PARTIAL |
| Operational Digital Twin | Time-aware snapshot reports observed entities, evidenced relationships, freshness and source-version coverage; full operational state model and validated executive health roll-up remain incomplete | NOT CERTIFIED |
| Predictive Early Warning | Evidence-backed overdue, vendor-concentration and stale-source indicators implemented; historical predictive-model validation is not completed | NOT CERTIFIED |
| Governed Automation | Readiness rubric and hard authorization gate implemented; consequential autonomous execution remains disabled | PARTIAL |
| Executive workspace | Command Centre and integrated workspace route implemented; role administration, accessibility/responsive review and complete executive reporting still require review | PARTIAL |
| QuickBooks OAuth | Free Intuit Developer sandbox company exists; Preview has sandbox-scoped Intuit configuration; no successful OAuth callback/token exchange demonstrated | BLOCKED |
| QuickBooks initial sync | Isolated TEST currently has 0 QuickBooks connections, 0 source records, 0 sync runs and 0 sync jobs | BLOCKED |
| QuickBooks webhooks | Endpoint and signature-verification code/tests exist; signed provider delivery, replay/idempotency and token-refresh recovery not demonstrated against an actual sandbox connection | BLOCKED |
| Authentication and email | Signup, confirmation, resend, recovery and fresh-login journey not fully browser/inbox certified on the current Preview | BLOCKED |
| Stripe TEST lifecycle | Hosted checkout, signed event, reconciliation, entitlement, cancellation, renewal and downgrade not certified end-to-end on current Preview | BLOCKED |
| Upload and private reporting | CSV ingestion and report routes exist; hostile/invalid uploads, private PDF ownership and second-tenant denial need current Preview proof | PARTIAL |
| Tenant isolation | RLS and tenant-scoped implementation/tests exist; full two-tenant API/storage/report/integration adversarial suite not completed | PARTIAL |
| Production release | PR #52 remains draft and unmerged; no 5.0 Production migration or promotion has been performed | HOLD — do not promote |

## Mandatory release proof

1. Authenticated customer walkthrough on the exact latest Preview deployment.
2. Two-tenant positive/negative tests for APIs, tables, uploads, source records, evidence and private reports.
3. Free Intuit Sandbox OAuth, secure token storage, initial sync, Vendor master sync, signed webhook acceptance/rejection, replay, refresh and disconnect. No paid QuickBooks plan or card is required or authorized.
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
