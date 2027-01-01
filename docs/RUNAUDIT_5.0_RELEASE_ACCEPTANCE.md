# RunAudit 5.0 — Release Acceptance Matrix

Checkpoint: 2026-12-29. This matrix is evidence-led; a code path or green build does not equal end-to-end certification.

Latest Preview build: `https://iposhells-site-l0ocfuttq-richs-projects-bbfddc43.vercel.app` · deployment `dpl_3Bvn2Nc4pwRA8ogjtpwQHZ8LBJbs` · branch commit `996c3941a38f15909e76f492cea2a37a1e3ded2a`. Vercel reports READY. Four GitHub Actions PR workflows are green: build, production integration validation, backend certification and production CI. Automated regression reports **157 tests passed, 0 failed, across 27 suites**; production build and TypeScript validation passed; dependency audit found 0 vulnerabilities. Preview routes `/workspace` and `/dashboard/command-center` return HTTP 200; unauthenticated protected workspace and QuickBooks status APIs correctly return HTTP 401. Certification's unauthenticated checkout and unsigned webhook probes passed.

The deterministic QuickBooks fixture test exercises seven representative entity types (Account, Vendor, Department, Class, Bill, Invoice and Purchase), Bill line references, AP mapping and PII exclusion. The fixture is explicitly synthetic/offline; it is **not** a real Intuit OAuth session or provider data import. The Stripe recovery work now includes a server-side, account-bound reconciliation endpoint that independently verifies the returned paid Checkout Session, package, price, amount, customer and active no-trial subscription before granting entitlement; the 5.0 checkout/account pages route a recovered customer to `/workspace`. Refund webhook handling now reads the customer reference directly from the signed `charge.refunded` payload, reducing unnecessary Stripe API read permission.

## Isolated TEST database snapshot

Queried on 2026-12-29 against RunAudit-Isolated-Test (`bylzhmpcsyexhibfzcmx`), with counts only; no customer email or token values exposed:

| Area | Count / state |
|---|---:|
| Registered users / email-confirmed users | 4 / 4 |
| Subscription rows | 4 |
| Active / canceled subscriptions | 3 / 1 |
| Completed checkout records | 3 |
| Processed Stripe webhook records | 3 (2 `customer.subscription.updated`, 1 `customer.subscription.deleted`; no `checkout.session.completed` event in this TEST snapshot) |
| Completed CSV audit runs | 5 |
| Findings / recommendations | 18 / 18 |
| Executive reports | 5 |
| Operational graph entities / observations / relationships | 0 / 0 / 0 |
| Financial evidence entries | 0 |
| Improvement interventions / measurements | 0 / 0 |
| QuickBooks connections / sync jobs / sync runs | 0 / 0 / 0 |
| Imported source records / source versions | 0 / 0 |

Security snapshot: all 34 public tables have row-level security enabled (0 tables without RLS). User-facing SELECT policies bind rows to auth.uid(); server-managed tables with no client policies remain closed to direct client roles. Both Storage buckets (`customer-data` and `executive-reports`) are private, limited to CSV/Excel and PDF respectively, with 10 MB size limits. RLS is not FORCE-enabled, so service-role/owner bypass must remain server-only and secret-protected.\n\nInterpretation: the TEST environment contains existing authenticated accounts, subscription rows, processed webhook records, completed CSV audits, findings and reports. This does not yet prove a complete application-originated checkout lifecycle. All five completed audit runs are CSV uploads. The 5.0 operational graph, financial evidence ledger and improvement outcomes are not populated by an actual connected provider in TEST.

## Video and public-site inventory

- The current `main` homepage embeds `/RunAudit_full_commercial_with_user_audio%20(1).mp4` (11.92 MB, approximately 96.7 seconds). The asset exists in `public/` on `main` and the current public `runaudit.io` video URL returned HTTP 200.
- The separate intended 75-second final file `runaudit-commercial-final.mp4` (4.92 MB, H.264/AAC, 1280×720) is present in the user's ChatGPT Library but is **not** the asset currently committed to the repository. It still needs to be uploaded under the previously requested canonical name `runaudit-commercial.mp4` and selected for the refreshed homepage.
- The existing public homepage still presents the earlier workflow-efficiency messaging. The agreed 5.0 website refresh is a separate post-engineering phase; preserve RunAudit logo/brand identity and the navy/blue, gold/emerald direction, keep the approved pricing and payment links unchanged, and avoid IPOShells references. The saved creative direction uses “We Find. We Fix. We Prove. We Improve.” and the Corporate, Government, Schools & Universities, Healthcare, Foundations and Enterprise Integrations audience paths. Remove or clearly label unsupported illustrative metrics such as +28% or $1.2M before publication.

| Area | Current evidence | Status |
|---|---|---|
| Source identity | PR #52 branch `feat/ap-intelligence-vertical-slice-2026-12-23`; exact commit and READY Preview deployment are recorded above | PASS for Preview identity |
| Public site and commercial boundary | No changes to LIVE Stripe products, six payment links, prices, tax settings, Production Supabase or public marketing-site design during this 5.0 Preview work | PASS — unchanged |
| TEST environment | Preview points to isolated RunAudit TEST Supabase project `bylzhmpcsyexhibfzcmx`; Intuit environment is explicitly `sandbox`; no Production migration or promotion performed | PASS for environment separation |
| Build and Preview | Latest deployment READY; Command Centre and workspace routes HTTP 200; unauthenticated protected APIs HTTP 401 | PASS for deploy and basic boundary |
| Automated regression | 156 tests passed, 0 failed, 26 suites; production build and TypeScript pass; dependency audit 0 vulnerabilities; four PR workflows green | PASS for automated checks |
| QuickBooks offline fixture | Synthetic seven-entity fixture normalizes; Bill-to-Vendor/Account/Department/Class evidence and AP mapping pass; vendor email PII excluded | PASS for deterministic adapter fixture only |\n| Stripe checkout recovery | 5 recovery regression tests pass; endpoint checks exact user-bound paid session, package, price, amount and active no-trial subscription; no new charge/session creation | PASS for code-level verification; live TEST journey pending |\n| Stripe refund webhook | 4 regression tests pass; refund customer reference is read from signed event payload; dispute/fraud events retain charge lookup path | PASS for code-level verification; provider delivery pending |
| Operational Intelligence Graph | Tenant-scoped entities/relationships and source-version links implemented; no provider source data currently imported in TEST | PARTIAL |
| Financial Evidence Ledger | Immutable financial evidence entries and source bridges implemented; no customer evidence entries yet | PARTIAL |
| Improvement Effectiveness | Objectives, interventions, measurements, follow-up and verification foundation implemented; no real customer intervention outcomes | PARTIAL |
| Operational Digital Twin | Time-aware snapshot reports observed entities, evidenced relationships, freshness and source-version coverage; full operational state model and validated executive health roll-up remain incomplete | NOT CERTIFIED |
| Predictive Early Warning | Evidence-backed overdue, vendor-concentration and stale-source indicators implemented; historical predictive-model validation is not completed | NOT CERTIFIED |
| Governed Automation | Readiness rubric and hard authorization gate implemented; consequential autonomous execution remains disabled | PARTIAL |
| Executive workspace | Command Centre and integrated workspace route implemented; role administration, accessibility/responsive review and complete executive reporting still require review | PARTIAL |
| QuickBooks OAuth | Free Intuit Developer sandbox configuration exists; no successful OAuth callback/token exchange demonstrated. No paid plan or card is required for a Developer Sandbox; this remains a provider authorization gap, not a reason to purchase QuickBooks | BLOCKED |
| QuickBooks initial sync | Isolated TEST currently has 0 QuickBooks connections, 0 source records, 0 sync runs and 0 sync jobs | BLOCKED |
| QuickBooks webhooks | Endpoint and signature-verification code/tests exist; signed provider delivery, replay/idempotency and token-refresh recovery not demonstrated against an actual sandbox connection | BLOCKED |
| Authentication and email | Signup, confirmation, resend, recovery and fresh-login journey not fully browser/inbox certified on the current Preview | BLOCKED |
| Stripe TEST lifecycle | Verified checkout recovery code and refund-event mapping are now covered by automated tests; TEST database still has no `checkout.session.completed` event. Actual paid application-originated checkout, signed webhook reconciliation, entitlement, cancellation, renewal and downgrade are not yet certified end-to-end on the current Preview | BLOCKED |
| Upload and private reporting | Five CSV runs and five executive reports exist; hostile/invalid uploads, private PDF ownership and second-tenant denial need current Preview proof | PARTIAL |
| Tenant isolation | RLS and tenant-scoped implementation/tests exist; full two-tenant API/storage/report/integration adversarial suite not completed | PARTIAL |
| Production release | PR #52 remains draft and unmerged; no 5.0 Production migration or promotion has been performed | HOLD — do not promote |

## Mandatory release proof

1. Authenticated customer walkthrough on the exact latest Preview deployment.
2. Two-tenant positive/negative tests for APIs, tables, uploads, source records, evidence and private reports.
3. Free Intuit Sandbox OAuth, secure token storage, initial sync, Vendor master sync, signed webhook acceptance/rejection, replay, refresh and disconnect. No paid QuickBooks plan or card is required or authorized. If Intuit blocks its Developer Sandbox with a payment-card demand, keep the connector in fixture-tested/offline status and use CSV or another approved provider rather than purchasing a subscription.
4. Stripe TEST checkout and webhook reconciliation for all package entitlements without changing LIVE products or prices.
5. Signup confirmation, resend, forgot-password, reset and fresh-session verification in a real inbox.
6. Valid, invalid, oversized, malformed and hostile upload fixtures; private PDF download ownership and cross-tenant denial.
7. Early-warning trigger tests with known true/false positives and evidence references; no predictive language until historical performance is measured.
8. Operational Digital Twin freshness, coverage, unknown-state and tenant-isolation tests.
9. Final independent review of build, runtime logs, RLS, secrets scope, accessibility, responsive behavior and rollback plan.
10. Upload and verify the 75-second final commercial under `public/runaudit-commercial.mp4`, then update the homepage during the agreed 5.0 design refresh.

## Release decision

- **BLOCKED:** a mandatory gate fails or has no evidence.
- **PARTIAL:** implementation exists but security, integration or customer proof is incomplete.
- **READY FOR REVIEW:** all isolated TEST and Preview gates pass and a production plan is prepared.
- **CERTIFIED:** independent review of all required evidence passes and explicit production release approval is recorded.

No merge to `main`, Production migration or Production promotion is implied by this matrix.

## 2026-12-29 — Current-head verification addendum

This addendum supersedes the earlier Preview commit/deployment identifiers above where they differ. Current PR head: `5fd298b955eb36ac6905d7e4e3df3facf424ee16`. Current READY Preview deployment: `dpl_DXRmesgPsGqU2vfKBqy5H4ckNRpw` at https://iposhells-site-oytl61un0-richs-projects-bbfddc43.vercel.app.

Exact-current-head CI evidence:
- Production CI, production integration validation, build, and backend certification: all four workflows completed successfully.
- Backend certification job: 156 tests passed, 0 failed; production build and TypeScript validation passed; `npm audit --audit-level=high` found 0 vulnerabilities.
- Certification artifact `runaudit-certification-52532379124` records overall status **PARTIAL** and explicitly excludes live Stripe/Supabase paid lifecycle, signed webhook replay/concurrency, authenticated tenant-isolation proof, deployed CSV/private-PDF journey, cancellation/renewal/failure downgrade, transactional email, backup/restore rehearsal, and provider-specific live sync.
- Current Preview smoke checks: `/workspace`, `/dashboard/command-center`, `/account`, `/checkout`, `/auth/login`, `/auth/forgot-password`, and `/auth/reset-password` return HTTP 200. Protected QuickBooks and intelligence APIs return HTTP 401 without a session; checkout GET returns HTTP 405 because the route is POST-only. No Vercel Preview runtime error/fatal logs were found in the last 24 hours.

Current isolated TEST database security and data state:
- All 34 public tables have RLS enabled.
- Seven RLS-enabled server-managed tables have no customer policies; direct anon/authenticated SELECT/INSERT/UPDATE/DELETE grants were verified absent for those tables.
- `customer-data` and `executive-reports` Storage buckets are private, each with a 10 MB limit; customer data allows CSV MIME types and executive reports allow PDF.
- Supabase Auth leaked-password checking is a Pro-plan feature. Both RunAudit Supabase projects are in the Free organization, and the user has explicitly ruled out a paid upgrade. Treat this as a documented Free-plan limitation, not a release blocker. The application now enforces a 10+ character password containing uppercase, lowercase, a number and a symbol at signup and password reset. The remaining free-plan dashboard check is to align Auth minimum length and character-type settings with that policy; do not upgrade.
- The 5.0 graph/evidence/improvement and integration source tables remain empty in isolated TEST: 0 entities, observations, relationships, financial evidence entries, objectives, interventions, measurements, QuickBooks connections, sync jobs/runs, source records or source versions. Existing CSV audit/report records do not constitute provider-backed 5.0 graph data.
- Isolated TEST has the five 5.0 migrations (`tenant_composite_integrity`, `operational_intelligence_foundation`, `tenant_fk_indexes`, `operational_entity_observations`, `automation_readiness_score`). Production does not yet have these migrations; its current migration history ends at `operational_ticket_audit_run_index`. No production migration was applied.

Release decision remains **PARTIAL / HOLD**. The QuickBooks adapter and synthetic seven-entity fixture are tested, but no real OAuth callback, provider import, signed provider webhook, or token-refresh lifecycle has been demonstrated. Do not request or enter a payment card or paid QuickBooks plan. Keep the connector inactive if Intuit requires paid access.

The existing homepage video remains unchanged. The new 5.0 video is a separate creative deliverable and must not be published or substituted until its script is approved. Homepage redesign and video publication remain post-backend tasks.

## 2026-12-29 — Operational CSV bridge and warning-engine extension

Latest application commit: `69c03b6b7a400f1ba9fd0d188e00d67c9c16f73d`. READY Preview deployment: `dpl_9vx1nt8QkqTEQAokL6FEJv224cWU` at https://iposhells-site-ri17jdpt0-richs-projects-bbfddc43.vercel.app.

Additional backend work now present in Preview:
- Existing authenticated CSV upload flow invokes a separate 5.0 operational-feed importer after the legacy screening report is created.
- The importer recognizes a deliberately narrow operations schema (`record_id`, `status`, `updated_at`; owner/department/team optional), creates tenant-scoped CSV source connection/sync run, immutable source records and versions, operational-record/responsible-party graph entities, observations and `assigned_to` relationships.
- Repeated identical rows are deduplicated. Conflicting duplicate IDs, invalid timestamps and unsupported schemas are rejected/quarantined; arbitrary columns are not guessed and no financial amount or savings is inferred.
- The 5.0 Command Centre API now reads imported operational CSV records and emits deterministic, source-referenced status, unassigned-owner and stale-record warnings. Each warning is marked as a review-required rule-based indicator, not a diagnosis or forecast.
- Digital Twin source-version coverage now includes observed graph entities and relationships as well as financial source transactions, so a verified operational-only graph is not incorrectly reported as having zero source coverage.
- Unit tests cover the synthetic operations feed (six rows, five unique records, one exact duplicate), eight graph entities, four evidence-linked assignments, nine observations, quarantine cases, operational warnings and source coverage.

Latest validation for this application commit:
- All four PR workflows completed successfully: backend certification, production CI, production integration validation and build.
- Backend certification: **168 tests passed, 0 failed**; build and TypeScript checks passed; dependency audit found **0 vulnerabilities**.
- Latest Preview pages `/workspace`, `/dashboard/command-center`, `/auth/login` and `/auth/forgot-password` returned HTTP 200. Protected intelligence API returned HTTP 401 without a session; the new import endpoint is POST-only (GET returns HTTP 405). No Preview runtime error/fatal logs were found in the last 30 minutes.
- The two previously uploaded synthetic operations CSV assets remain in isolated TEST, but the new importer has not yet been executed through an authenticated session. The TEST graph/source tables therefore still require the signed-in import proof; unit tests are not represented as database end-to-end certification.

Release decision remains **PARTIAL / HOLD**. Required remaining proof includes an authenticated import against isolated TEST, fresh customer signup/login/recovery, two-tenant isolation, Stripe TEST checkout/webhook/subscription lifecycle, private report retrieval, real provider authorization/sync if available without paid access, and a full backup/data-restore rehearsal. The Pro-only leaked-password check is documented as unavailable on the user's Free plan; the app-level stronger password policy is implemented without upgrading. Production still lacks the 5.0 migrations; none have been applied. Do not merge/promote until the remaining gates pass.

## 2026-12-29 — Existing-upload backfill

Application commit `7287fdf3f3b8694daa6ac853a86a88711261ad5b` adds a tenant-authenticated, idempotent backfill path. On opening the signed-in workspace, RunAudit checks the latest ready CSV asset and imports it into the 5.0 operational graph if that asset has not already been imported. It does not require the customer to re-upload an existing file. Repeated page visits skip the same asset by its source-asset cursor. The normal upload flow also imports newly uploaded supported operational CSVs.

The latest application commit has a READY Preview deployment (`dpl_9TaB6KNBx221gapJ6wLBzJKW8X1i`). All four PR workflows passed on that commit; backend certification reports **168/168 tests passed**, 0 vulnerabilities, and successful TypeScript/build validation. Preview route smoke tests and runtime error-log checks passed. The signed-in backfill has not yet executed against the two existing TEST assets; this remains the immediate manual acceptance check.

## 2026-12-29 — 5.0-only backend certification checkpoint

Latest application commit: `c05d9ce975f607ec21a1d32ec4ca663616570dea`. READY Preview deployment: `dpl_ASp3hR7GNEQ5fykGoSqopukgUan7` at https://iposhells-site-f81ag56m5-richs-projects-bbfddc43.vercel.app.

### 5.0-only scope and automated certification
- The default `npm test` and Vercel build now run the focused **RunAudit 5.0 backend suite only**. The complete historical suite remains available separately as `npm run test:all`; it is not part of this 5.0 certification run.
- The focused suite includes Operational Intelligence Graph, Financial Evidence Ledger, Improvement Effectiveness, Digital Twin, deterministic early warnings, automation readiness/governance, QuickBooks normalization/analytics/AP mapping/audit pagination/webhooks/scheduling and the integration worker.
- Latest 5.0-only CI: **140 tests passed, 0 failed**; TypeScript and production build passed; dependency audit found **0 vulnerabilities**. All four PR workflows passed: backend certification, production CI, production integration validation and Vercel build.
- The 5.0 QuickBooks graph mapper is now wired into the actual QuickBooks sync worker. After initial and incremental syncs, the worker rebuilds the graph from the current normalized Account, Vendor, Department, Class and Bill snapshot; attaches immutable source versions; upserts graph entities, observations and relationships in bounded pages; and records graph counts in sync reconciliation. This avoids losing master-data links when an incremental Bill refers to an unchanged Vendor or dimension.
- Reference-only Vendor/Department/Class/Account nodes retain the Bill source-version pointer that proves where the reference was observed; they are not misrepresented as authoritative master records.
- Financial evidence and measurement APIs now reject impossible calendar dates. Sustained/partially sustained/reversed improvement outcomes require immutable source-version evidence. Marking an intervention implemented or verified now requires explicit human approval and an actual-action description; verified dispositions require immutable evidence and record implementation/verification timestamps. Idempotent replays compare the approval decision and complete intervention identity.

### Isolated TEST database integration proof
A disposable synthetic certification fixture was inserted and removed within the isolated TEST project. It exercised the 5.0 source-version/graph/evidence/intervention pipeline, including three graph entities, two relationships, three immutable observations, a recommendation event, automatic finding-to-ticket creation, an approved intervention, a verified ledger entry with source link, a sustained follow-up measurement, and an automation-readiness assessment with the human-authorization gate closed. All assertions passed and fixture rows were cleaned up.

Additional database security checks:
- Composite tenant FK probe blocked a cross-tenant relationship.
- Authenticated RLS probe: owning tenant could see its synthetic row; a different tenant saw zero rows.
- 5.0 graph/evidence tables have RLS enabled, no direct anon SELECT, authenticated SELECT scoped to `auth.uid()`, no direct authenticated INSERT, and append-only source evidence/observation tables deny service-role UPDATE/DELETE.
- All 5.0 migrations are applied to the isolated TEST project. Production read-only preflight found **zero mismatches** across 12 existing tenant-linked relationships. No 5.0 migration has been applied to Production.

### Latest Preview checks
- `/workspace` and `/dashboard/command-center`: HTTP 200.
- Protected intelligence and improvement APIs: HTTP 401 without a signed-in session (expected).
- QuickBooks status: HTTP 401 without a signed-in session (expected); connect and mutation routes are method-restricted.
- No Preview error/fatal runtime logs found in the 30-minute check window.

### Remaining external/customer certification gates — release is not yet 100%
- No authenticated customer session has executed the Preview 5.0 APIs end-to-end. The unauthenticated probes above prove access is denied, not that a real customer session succeeds.
- QuickBooks sandbox app credentials are present in the Preview branch configuration and `INTUIT_ENVIRONMENT=sandbox`; the Intuit Developer page has sandbox company `9341458988667605`. OAuth consent, token exchange, initial import and signed webhook replay have **not** been executed. No card or paid plan is required or authorized; leave this connector inactive until a genuinely free sandbox authorization is completed.
- Supabase Auth's leaked-password protection advisory remains visible in both isolated TEST and Production because the organization is on the Free plan; Supabase documents this feature as Pro and above. The user has declined a paid upgrade. Signup and password reset now enforce 10+ characters with uppercase, lowercase, digit and symbol; the Free-plan Auth dashboard minimum-length/character settings still need alignment.
- A fresh authenticated signup/confirmation/recovery walkthrough, authenticated tenant-isolation/API/report ownership checks, and a current full backup/restore rehearsal remain outstanding.
- Production migration, production deploy, merge and release promotion remain on HOLD. The latest successful backup/restore workflow run is the previous scheduled run; it has not been repeated against this 5.0 release candidate.

**Status: 5.0 backend code and isolated schema/integrity checks substantially certified; real authenticated/provider end-to-end and production release gates remain PARTIAL/HOLD.**

## 2026-12-29 — CFO exposure and receivables coverage

Latest application commit: `5a587b43fc7a9e5c30d62990e0c7eb26cef411b8`. READY Preview deployment: `dpl_DQvyMoooureGBSsunRGxEtaMF6XB` at https://iposhells-site-3j3pk3rag-richs-projects-bbfddc43.vercel.app.

Additional 5.0 capabilities now present:
- QuickBooks sync graph snapshot includes Invoice records as well as Account, Vendor, Department, Class and Bill. Each Invoice is linked to a reference-only Customer node using its immutable source version; no customer contact PII is copied.
- QuickBooks Account normalization now retains explicit `CurrentBalance` and currency. The graph carries this source value on the Account entity.
- Executive Intelligence API now returns currency-separated receivables, payables and QuickBooks-reported bank-account balances. Outstanding exposure uses only explicit QuickBooks `Balance`; it never assumes the full document total remains unpaid. Bank balances are explicitly labeled as chart-of-accounts values, not live bank-verified cash. Net receivables-minus-payables is labeled document exposure, not a cash-flow forecast.
- Deterministic early warnings now include overdue customer invoices alongside overdue supplier bills. Both require positive recorded balances and due dates; same-day due dates are not flagged overdue. All warnings remain review-required and source-referenced.
- The financial exposure helper reports missing balances/currency and truncated source coverage instead of fabricating values; currencies are never combined.

Latest 5.0-only certification:
- **148 tests passed, 0 failed**.
- TypeScript and production build passed.
- Dependency audit: **0 vulnerabilities**.
- All four PR workflows passed on the latest commit.
- Latest Preview `/workspace` and `/dashboard/command-center` returned HTTP 200. Protected intelligence, improvement and QuickBooks status APIs returned HTTP 401 without a signed-in session; QuickBooks connect is POST-only. No Preview runtime error/fatal logs found in the last 30 minutes.

The earlier isolated TEST database graph/evidence/RLS integration proof remains valid; no schema migration was added in this increment. Production still has no 5.0 migrations applied.

Release blockers remain: no authenticated customer session has exercised the 5.0 API; QuickBooks OAuth/token exchange and provider webhook replay have not run; a current full backup/restore rehearsal and production migration/deploy are not complete. The Pro-only leaked-password check is an accepted Free-plan limitation, with stronger application password rules implemented. Keep merge and Production promotion on HOLD.

## 2026-12-29 — Objective authoring and complete evidence payload

Latest application commit: `08f2ac44bf0555563d302b7094e4c262b252ff53`. READY Preview: `dpl_BdAq9K1rQa2C8WiFNpK7WTvJ5tSJ` at https://iposhells-site-nojclh2gt-richs-projects-bbfddc43.vercel.app.

Additional backend work:
- Added authenticated `POST /api/workspace/improvement` for customer-stated objectives. It validates objective keys, title/description bounds, all-or-none metric/target/unit fields, priority, units and hard constraints; uses the service role only after auth/entitlement checks; and handles same-key create retries idempotently. Objective writes are tenant-bound.
- Objective GET/intelligence payloads now expose objective key/version, hard constraints and effective period, and return only current objective versions.
- Executive Intelligence API now returns graph observations and their source-version details; Financial Evidence Ledger entries include linked source versions and contribution roles; recommendation events include source links; improvement measurements and automation-readiness assessments include resolved source-version evidence.
- API coverage flags now identify when bounded graph, event, ledger, intervention, measurement or evidence-source result sets are truncated instead of silently implying a complete snapshot.
- Isolated TEST objective insertion passed. RLS probe returned one row to the owning tenant and zero to a second tenant; anon SELECT and authenticated INSERT are denied while authenticated own-tenant SELECT and service-role INSERT are granted. The synthetic objective row was deleted after verification.

Latest 5.0-only validation:
- **154 tests passed, 0 failed**.
- TypeScript and production build passed.
- Dependency audit: **0 vulnerabilities**.
- All four PR workflows passed on the latest application commit.
- Preview `/workspace` and `/dashboard/command-center` returned HTTP 200. Protected intelligence/improvement/QuickBooks APIs returned 401 without a session; mutation endpoints returned 405 to GET, as expected. No Preview runtime error/fatal logs found in the 30-minute check window.

The authenticated customer-session/API execution, real Intuit sandbox OAuth and webhook replay, current full backup/restore rehearsal and Production migration/deployment remain external release gates. The Supabase Pro-only leaked-password check is not pursued because the user requires the Free plan; app-level password-strength enforcement is in place. Production remains untouched and the PR remains draft/unmerged.


## 2026-12-29 — Current-head and Preview routing verification

Verification performed against PR #52 on 2026-12-29 after application commit `08f2ac44bf0555563d302b7094e4c262b252ff53` and documentation commit `70ec6daab029dd337c9dcbc53c8a12e386cee05b`.

- The application/CI evidence was verified on PR head `70ec6daab029dd337c9dcbc53c8a12e386cee05b`; PR #52 remains open and draft. Its four required workflows (backend certification, production CI, production integration validation and Vercel build) completed successfully. The certification job log confirms **157 tests passed, 0 failed**, production build/type validation passed, and dependency audit found **0 vulnerabilities**. The subsequent documentation-only evidence commits are `70ec6da` and `51ea2da`; they do not change application code. Do not treat green CI as authenticated customer or provider certification.
- Current READY Preview deployment: `dpl_DkyY8fg1Yw2N2NM63emf8JJLGP9s`, URL https://iposhells-site-r0fdmu3jm-richs-projects-bbfddc43.vercel.app, branch `feat/ap-intelligence-vertical-slice-2026-12-23`, commit `70ec6daab029dd337c9dcbc53c8a12e386cee05b`. No Preview error/fatal runtime logs were returned in the latest 50-minute query.
- The registered stable Intuit callback alias `iposhells-site-git-feat-ap-intel-e7c392-richs-projects-bbfddc43.vercel.app` was found pointing to an older deployment (`a103c9f...`). It has now been reassigned to the current READY Preview deployment `dpl_DkyY8fg1Yw2N2NM63emf8JJLGP9s` and the alias mapping was re-read and verified. The Preview branch environment's `INTUIT_REDIRECT_URI` and `NEXT_PUBLIC_SITE_URL` already reference this stable alias. No Production alias or domain was changed.
- The Preview branch environment is isolated to TEST mode: `STRIPE_EXPECTED_MODE=test`, Supabase URL points to `bylzhmpcsyexhibfzcmx` (RunAudit-Isolated-Test), and Intuit environment is `sandbox`. Intuit client ID, client secret, webhook verifier, and redirect URI variables exist on this Preview branch. Secret values were not decrypted or exposed.
- Current isolated TEST database migration history contains the five 5.0 migrations: `tenant_composite_integrity`, `operational_intelligence_foundation`, `tenant_fk_indexes`, `operational_entity_observations`, and `automation_readiness_score`. Production migration history ends at `operational_ticket_audit_run_index`; none of those five 5.0 migrations has been applied to Production.
- Read-only counts on the isolated TEST database show zero rows in each of: QuickBooks/integration connections, sync jobs/runs, source records/versions, operational entities/observations/relationships, financial evidence entries, customer objectives, improvement interventions and improvement measurements. This confirms that a real provider import and authenticated 5.0 data journey have not yet been demonstrated in this snapshot.
- Supabase security/health checks complete on both TEST and Production. The leaked-password protection warning remains on both projects; it is a Pro-plan feature and the user has prohibited a paid upgrade. Seven RLS-enabled server-managed tables have no client policies; retain their server-only access design and do not add broad client policies to silence the informational lint.
- A currently signed-in session observed on `runaudit.io/dashboard` belongs to `ricklplot@gmail.com` but its Core Ops & Controls subscription is canceled, so it cannot prove active-paid workspace access. Do not use the LIVE site/session to bypass Preview certification or alter its subscription.
- Outstanding external proof remains: a fresh authenticated paid TEST account/session; successful 5.0 CSV upload/import and private PDF retrieval; two-customer isolation; Stripe TEST checkout/webhook reconciliation and cancellation/renewal/downgrade lifecycle; Intuit sandbox OAuth consent/token exchange and provider import; signed Intuit webhook replay; and a current backup/restore rehearsal. The connected local browser is in Chat/read-only mode for this task, so no form submission, navigation, or interactive consent was performed.

**Release decision remains PARTIAL / HOLD.** Keep PR #52 draft/unmerged and Production Supabase, LIVE Stripe products/payment links/prices/tax settings, and `runaudit.io` production deployment unchanged until every required gate has evidence.


## 2026-12-29 — Full regression gate and latest backup evidence

Latest verified application/CI branch commit: `824b6732ff05bd93dc7108f1dfaadbdab31193cc`. Latest READY Preview deployment: `dpl_4rbRie2gZ7it5iZNj68GeQ6WY1mF` at https://iposhells-site-j7gb7fos6-richs-projects-bbfddc43.vercel.app. The stable Intuit callback/site alias now resolves to this same deployment. No Preview error/fatal runtime logs were returned in the latest 50-minute query.

- The default `npm test` script now runs the full historical + 5.0 regression suite (`npm run test:all`); the focused 5.0 suite remains separately gated as `npm run test:5.0`. The Vercel build hook also uses the full default test suite.
- On commit `824b673`, all four PR workflows completed successfully: backend certification, production CI, production integration validation and Vercel build.
- Backend certification log confirms **191 full regression tests passed, 0 failed**, and **157 focused 5.0 tests passed, 0 failed**. TypeScript/production build passed; dependency audit found **0 vulnerabilities**; Preview unauthenticated checkout and unsigned Stripe webhook probes passed.
- A scheduled encrypted database backup and disposable restore rehearsal completed successfully on 2026-12-29 (`52572152543`). It uploaded artifact `runaudit-production-db-52572152543` (483,822 bytes; retained until 2027-03-29). Important scope limitation: the workflow restores **public schema definitions only (pre-data)** into disposable PostgreSQL; it does not restore production table data, auth users, storage objects, or secrets. Record this as a successful encrypted dump + schema-restore rehearsal, not a complete disaster-recovery/data-restore certification.
- No production migrations, LIVE Stripe changes, production deploy, or customer data modifications were made by these steps.


- A read-only check confirms an existing email-confirmed account in isolated TEST has an active Enterprise Suite monthly entitlement. The currently signed-in LIVE `runaudit.io` session is a separate canceled Core Ops & Controls subscription. Use the stable 5.0 Preview alias for certification; do not reset the existing password or change LIVE billing to work around the environment difference.

**Release status remains PARTIAL / HOLD.** Automated regression and build gates are now stronger and green. The remaining release blockers are live authenticated customer journey proof, Stripe TEST paid lifecycle/reconciliation and cancellation/renewal/downgrade proof, actual Intuit sandbox OAuth/token exchange/import and signed webhook replay, cross-customer private upload/PDF denial tests, and a full data-level restore rehearsal. The isolated TEST graph and integration tables still have zero provider-backed rows.


## 2026-12-29 — Stripe webhook claim-order hardening

A code review of the paid-checkout webhook found an ordering hazard: the handler wrote trusted RunAudit account/package metadata onto the Stripe subscription before atomically claiming the one-time pending checkout reference. If that claim failed, a later subscription lifecycle event could potentially resolve the newly written metadata and activate an entitlement despite the checkout-reference claim having failed.

The handler now atomically claims the exact pending checkout reference first, then writes the verified account/package metadata to the Stripe subscription. A retry of the same signed event can reuse the same Session/Subscription claim idempotently if the metadata update or subsequent entitlement write fails. A regression test asserts that the claim operation remains before the Stripe metadata mutation, and the test is included in the focused 5.0 suite.

Commit: `0916fd1be8f9db4c232f7138c967f9a7355ea949` (handler), followed by regression-test commits. CI has not yet reported a run for the latest branch head at the time of this addendum. This is a code-level hardening change, not proof of a completed hosted TEST checkout or production release.

Release remains **PARTIAL / HOLD** until all mandatory authenticated customer, Stripe TEST, tenant isolation, private-report and provider integration gates are evidenced.
