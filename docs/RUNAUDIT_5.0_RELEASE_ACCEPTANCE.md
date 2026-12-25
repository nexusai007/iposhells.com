# RunAudit 5.0 — Release Acceptance Matrix

This matrix is the release gate. Status is intentionally **NOT CERTIFIED** until an evidence artifact or reproducible test result is attached to each required gate.

| Area | Required proof | Current known position | Gate |
|---|---|---|---|
| Source identity | Exact branch, commit, Vercel deployment, TEST project and environment scopes recorded | Prior workspace URL was a certification alias; PR #52/#53 are separate open drafts | BLOCKED |
| Signup and email confirmation | New TEST account, delivered confirmation email, callback, session and login | TEST SMTP recovery request now returned HTTP 200 after lowercase username correction; confirmation flow still needs inbox verification | PARTIAL |
| Password recovery | Delivered email, valid callback, password update, fresh login | Recovery request returned HTTP 200; end-to-end link and password update must be verified | PARTIAL |
| Confirmation resend | Delivered resend email and successful callback | PR #53 adds resend path; not fully certified | BLOCKED |
| Checkout | Stripe TEST hosted checkout, signed webhook, reconciliation and duplicate-event safety | TEST Stripe secret/account validity and full lifecycle not yet proven | BLOCKED |
| Entitlements | Correct package and workflow entitlements on active subscription; deny expired/cancelled access | Existing entitlement foundation; end-to-end lifecycle unverified | BLOCKED |
| CSV ingestion | Valid/invalid/oversize/hostile files, limits, idempotency, provenance and cleanup | Existing deterministic screening path | PARTIAL |
| Private reports | Authenticated owner download; unauthorized and cross-tenant access denied | Route uses authenticated user and owner-scoped report lookup; negative tests required | PARTIAL |
| Evidence ledger | Immutable source-version provenance, calculation version, currency and period | PR #52 adds foundation; tests need end-to-end API proof | PARTIAL |
| AP intelligence | Known-good, missing-evidence, duplicate, conflicting and cross-period fixtures; traceable findings | PR #52 foundation; live source ingestion and domain fixtures remain to validate | PARTIAL |
| Recommendation accountability | Tenant scope, idempotency, valid transitions, approval and history | PR #52 foundation; API security and end-to-end tests remain | PARTIAL |
| Improvement outcomes | Baseline, intervention, follow-up, recurrence and side-effect evidence | PR #52 foundation; no verified customer outcomes yet | PARTIAL |
| QuickBooks OAuth | Sandbox authorization, state validation, token exchange, secure storage, refresh/revoke | Development credentials configured; real user OAuth not completed | BLOCKED |
| QuickBooks initial sync | Imported source records, pagination/checkpoints, reconciliation and freshness | TEST currently has no imported source records or completed sync | BLOCKED |
| QuickBooks webhooks | Real signed delivery accepted; invalid signature rejected; replay idempotent | Endpoint/code/config exist; real signed delivery not proven | BLOCKED |
| Scheduled workers | Retry/backoff, dead-letter, idempotency, replay, monitoring and recovery | Operational foundation exists; full worker lifecycle not certified | BLOCKED |
| Tenant isolation | Two-tenant positive/negative tests across API, DB, storage, reports and integrations | Some SQL probes passed; full Preview API/browser suite incomplete | PARTIAL |
| Executive workspace | Overview, findings, action centre, integrations, evidence, performance, reports and admin | Existing workspace remains CSV-first | NOT BUILT |
| Production safety | No unintended Production DB, LIVE Stripe, pricing, domain or public design changes | Release boundary maintained to date | MUST RECHECK |

## Required fixture set

Maintain synthetic, non-customer fixtures for:
- clean source data;
- missing required values;
- exact duplicates and near-duplicates;
- conflicting status/date/amount records;
- stale and out-of-period records;
- multiple currencies and precision boundaries;
- malformed CSV, invalid encoding, oversized file, row/column limit breaches;
- formula-like cells and hostile filenames;
- missing, stale, revoked and insufficient-scope connector credentials;
- duplicate, delayed, out-of-order and invalid-signature webhooks;
- tenant A attempting to access tenant B records, storage objects, reports, exports, tickets and integration state.

## Mandatory release evidence

For each gate retain:
- exact test command or reproducible manual steps;
- environment and deployment URL;
- source commit SHA;
- sanitized request/response or test output;
- expected and actual result;
- issue reference for failures;
- reviewer and date.

Never include secrets, access tokens, raw customer data, or personally identifying source records in artifacts.

## Release decision

- **BLOCKED:** any mandatory gate fails or lacks evidence.
- **PARTIAL:** implementation exists but integration or security proof is incomplete.
- **READY FOR REVIEW:** all TEST gates pass; production plan is prepared but not executed.
- **CERTIFIED:** independent review of all required evidence passes and explicit production release approval is recorded.

No merge or Production promotion is implied by this matrix.
