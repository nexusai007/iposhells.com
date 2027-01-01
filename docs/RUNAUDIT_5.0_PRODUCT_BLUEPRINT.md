# RunAudit 5.0 — Product and Platform Blueprint

**Release intent:** Build RunAudit as an enterprise operational intelligence and continuous-improvement platform. CSV screening remains an ingestion path and deterministic control, not the product's centre of gravity.

**Product promise:** Find. Fix. Prove. Improve.

## Non-negotiable release boundaries

- Preserve the existing public runaudit.io design and customer-facing positioning unless separately approved.
- Do not change LIVE Stripe products, prices, payment links, tax configuration, subscriptions, or webhook configuration.
- Do not apply migrations or configuration changes to Production Supabase during this build.
- All new work and end-to-end tests target the isolated RunAudit TEST project and Vercel Preview deployments.
- Never label a connector, audit, saving, recommendation, or automated action as verified unless its evidence and test gates pass.
- Keep deterministic screening distinct from assurance, statutory audit, compliance certification, or independently verified savings.

## 5.0 product pillars

### 1. FIND — discover what matters

- Ingest source data from CSV and authorized connected systems.
- Normalize data without overwriting source evidence.
- Build tenant-scoped, versioned source records and provenance.
- Run deterministic controls first; make uncertainty and evidence gaps explicit.
- Surface operational, financial, data-quality, control, and process exceptions with severity, confidence, period, and source references.
- Support AP intelligence as the first vertical slice; expand by domain only when each control has documented inputs, logic, evidence, and tests.

### 2. FIX — turn findings into accountable work

- Convert actionable findings into recommendations and operational interventions.
- Assign accountable owners, due dates, severity-based SLAs, and status.
- Require human approval for consequential or irreversible actions.
- Record recommendation disposition, action history, approvals, and idempotency keys.
- Do not claim autonomous remediation until permissions, rollback, audit trail, and safety tests are complete.

### 3. PROVE — make every outcome defensible

- Maintain immutable source-version provenance and an evidence ledger.
- Record currency, period, calculation version, baseline, source references, and verification state for financial measures.
- Separate estimated opportunity, implemented change, measured result, and verified realized savings.
- Require follow-up and recurrence evidence before describing an improvement as sustained.
- Generate private, tenant-scoped executive reports with traceable findings, methods, limitations, and evidence references.

### 4. IMPROVE — continuously measure and learn

- Track baseline → intervention → follow-up → recurrence → side effects.
- Support configurable review cadence and scheduled screening only when worker execution, retries, idempotency, and failure visibility are validated.
- Show trend and outcome history without implying causation beyond the available evidence.
- Use automation-readiness scoring as a gate for human review, never as blanket authorization for autonomous execution.

## Customer workspace information architecture

The workspace should become an executive command centre with these areas:

1. **Overview:** current business health signals, priority risks, open actions, recent outcomes, and next review.
2. **Findings:** searchable findings with severity, evidence, confidence, period, source, and owner.
3. **Action centre:** recommendations, approvals, accountable work, SLA status, and intervention history.
4. **Connected systems:** provider connection state, scopes, last successful sync, freshness, errors, and disconnect controls.
5. **Evidence & data:** uploaded source files, source versions, import history, normalization lineage, and evidence ledger.
6. **Performance:** baselines, implemented improvements, measured outcomes, recurrence, and side effects.
7. **Reports:** private executive reports, downloadable evidence packs, and report history.
8. **Administration:** users, tenant roles, entitlements, billing handoff, security and audit events.

The current CSV upload flow remains accessible under Evidence & data as a first-class fallback and onboarding route.

## Platform architecture

- **Experience:** existing Next.js application and visual brand; evolve the authenticated workspace information architecture without redesigning the public marketing site.
- **Identity and tenancy:** Supabase Auth; tenant-scoped authorization; server-side authorization checks in addition to RLS.
- **Data and evidence:** Supabase Postgres with additive, reviewed migrations; tenant-composite constraints; immutable source/evidence history where required.
- **Ingestion:** provider adapters and CSV ingestion normalize into versioned source records; preserve raw-source provenance and idempotency.
- **Control engine:** versioned deterministic controls with explicit inputs, rule version, evidence, result, limitations, and test fixtures.
- **Workflow engine:** durable queue/worker model with retries, backoff, dead-letter handling, idempotency, observability, and replay controls.
- **Integrations:** OAuth state validation, least-privilege scopes, encrypted token storage, refresh rotation, signed webhook verification, reconciliation, and scheduled refresh.
- **Reporting:** private storage and authenticated, ownership-checked download endpoints; no public object URLs for customer reports.
- **Billing and entitlements:** Stripe remains the source of truth for paid package state; no free trial or price changes.
- **AI assistance:** may summarize, prioritize, and draft explanations from evidence; must cite source records, state uncertainty, and never invent evidence or verified outcomes. Consequential actions remain approval-gated.

## Integration certification contract

A provider is not “connected” merely because credentials exist or OAuth completes. Each connector must pass:

1. Credential and environment isolation (TEST credentials in Preview only).
2. OAuth state, callback, scope, token exchange, secure storage, refresh and revocation.
3. Initial sync with pagination, rate limits, checkpointing, and reconciliation.
4. Signed webhook delivery, signature rejection tests, replay/idempotency tests, and queue processing.
5. Scheduled refresh, retry/backoff, dead-letter visibility, and recovery.
6. Tenant isolation and data minimization.
7. Disconnect/revoke behavior and customer-visible status.
8. Evidence-backed reporting and source freshness.

QuickBooks is the first connector. Until all gates pass, display “Setup required” or “Not yet verified,” not “connected.”

## Security and trust requirements

- Enforce tenant ownership at every server route and database boundary; test cross-tenant access attempts.
- Never trust user-editable profile metadata for authorization or entitlements.
- Never expose Supabase service-role keys, provider secrets, or Stripe secret keys to the browser.
- Validate uploads by size, type, encoding, row/column limits, and safe parsing; isolate processing and prevent formula injection in exported spreadsheets.
- Use private storage, short-lived access where appropriate, safe filenames, and no-store headers for sensitive downloads.
- Verify webhook signatures against raw request bytes; make handlers idempotent.
- Record privileged actions, approvals, connector lifecycle, report generation, and data export.
- Apply least privilege, retention controls, and explicit disconnect/deletion workflows.
- Keep customer-facing claims proportionate to the evidence and product capability.

## Delivery sequence

### Phase 0 — Baseline and safety
- Pin the source commit, branch, Preview deployment, and TEST project.
- Inventory existing routes, tables, policies, workers, scheduled jobs, tests, and environment-variable scopes.
- Establish a 5.0 feature branch and acceptance matrix.
- Keep PR #52 and #53 isolated; do not merge on the basis of build success alone.

### Phase 1 — Customer foundation
- Finish signup, confirmation resend, login, password recovery, callback, password update, and session handling.
- Verify checkout reconciliation, subscription entitlement, account activation, cancellation and renewal in Stripe TEST.
- Verify upload → private report → download → tenant isolation.
- Establish consistent empty, loading, error, retry, and success states.

### Phase 2 — Intelligence foundation
- Integrate and validate the AP evidence/control vertical slice.
- Build findings and evidence views around source provenance and rule versions.
- Add recommendation accountability and operational work queues.
- Expose improvement measurements and readiness gates with honest limitations.

### Phase 3 — Connector reliability
- Complete QuickBooks Sandbox OAuth, initial sync, signed webhook, replay, scheduled refresh, reconciliation, disconnect, and tenant-isolation tests.
- Implement or explicitly defer Vendor master ingestion; do not imply the Vendor webhook selection alone synchronizes vendor records.
- Establish a reusable provider-adapter contract before adding Xero, NetSuite, Dynamics, ADP, Workday, Munis, or PowerSchool.

### Phase 4 — Executive command centre
- Replace the CSV-first dashboard hierarchy with the workspace information architecture above.
- Keep CSV ingestion discoverable as an input method.
- Add evidence-backed trends, action ownership, improvement outcomes, connector freshness, and report history.
- Preserve existing public site styling and customer-facing routes.

### Phase 5 — Release certification
- Run automated tests, build, type checks, security probes, RLS/tenant isolation tests, integration contract tests, and full browser-driven customer journey.
- Verify private report and data export authorization with a second tenant.
- Verify billing lifecycle and webhook idempotency in TEST.
- Verify recovery and confirmation emails in a real inbox.
- Only after all gates pass, prepare a production migration/deployment plan for explicit review. No automatic production promotion.

## Success definition

RunAudit 5.0 is ready only when a paid customer can securely onboard, connect or upload data, receive traceable findings, assign and manage corrective work, see evidence-backed outcomes over time, and access private reports—with every connector, workflow, and claim accurately reflecting its verified state.

A green build, a successful CSV upload, or an OAuth callback alone is not 5.0 certification.


## Six connected intelligence capabilities

1. **Operational Intelligence Graph** — tenant-scoped, source-versioned entities and relationships across departments, processes, systems, costs, vendors and operational performance. Each edge carries provenance and confidence; unknown relationships remain unknown.
2. **Financial Evidence Ledger** — transaction-level evidence, reconciliations, vendor spending, anomalies and financial outcomes, with currency, reporting period, calculation version and immutable source references. Estimates, exposures, cash impact and realized savings remain distinct.
3. **Improvement Effectiveness Engine** — objective → recommendation → accountable intervention → baseline → implementation → follow-up → recurrence/side-effect measurement. Ticket closure alone is never proof of improvement.
4. **Operational Digital Twin** — a time-aware operational state derived from observed entities, relationships, source freshness, control results and active interventions. The twin must distinguish observed facts, deterministic calculations, inferred hypotheses and unknown coverage.
5. **Predictive Early-Warning Engine** — versioned signals for emerging financial exposure, overdue obligations, concentration, process bottlenecks, deteriorating control metrics and stale data. Each warning must show trigger, evidence, period, severity, confidence, review horizon and recommended human response. Predictive claims require validated historical data and measured precision/recall; until then, label rules as indicators, not forecasts.
6. **Governed Automation** — readiness scoring plus hard authorization, safety, data-quality, reversibility and compliance gates. Human approval, least-privilege execution, idempotency, rollback and complete audit history are mandatory before any consequential automation is enabled.

These are connected product capabilities, not six unrelated dashboard cards. The Graph and Evidence Ledger supply the Twin and Early-Warning Engine; recommendations and warnings create accountable interventions; the Effectiveness Engine measures whether the intervention worked; Governed Automation determines whether any repeatable task may be safely assisted or automated.

## Capability implementation status at the current engineering checkpoint

- Graph, source-version provenance, vendor concentration and initial AP controls: implemented in the 5.0 engineering branch; TEST schema applied; provider data sync not yet certified.
- Financial evidence ledger, recommendation accountability, intervention records, measurements and readiness scoring: initial backend foundation and unit tests implemented; authenticated end-to-end customer workflow still requires certification.
- Executive Command Centre and integrated workspace: initial customer-facing views implemented; broader role administration, searchable findings, full report/evidence pack and operational trend views remain release work.
- Operational Digital Twin: graph-backed foundation exists; time-series state, coverage scoring and executive health roll-up remain incomplete.
- Predictive Early-Warning Engine: not yet certified; threshold indicators may be surfaced only when backed by observed evidence. Forecasting requires historical validation.
- Governed Automation: readiness scoring and authorization gates exist; autonomous execution is deliberately disabled pending permissions, approval, rollback and audit certification.
