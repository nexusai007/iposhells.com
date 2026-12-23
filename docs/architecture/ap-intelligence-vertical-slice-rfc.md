# RunAudit AP Intelligence Vertical Slice — Design RFC

Status: design-only; no database DDL has been applied.
Target environment: isolated TEST project `bylzhmpcsyexhibfzcmx`.
Base commit: `d1ef5b616bc0912c96d9a3798c1c0e8468398f17`.

## Objective

Prove one Accounts Payable workflow end-to-end over two consecutive reporting periods, using the existing RunAudit relational foundation. The durable product asset is not a chatbot or a graph visualization: it is a tenant-safe, source-traceable history of operational facts, decisions, interventions, financial evidence, and measured persistence.

## Existing foundation verified in TEST

The TEST catalog already contains:
- `integration_connections`, `integration_sync_runs`, `integration_source_records`, `integration_source_record_versions`
- `audit_runs`, `audit_findings`, `audit_recommendations`, `operational_tickets`
- `customer_data_assets`, `executive_reports`

Existing source records are keyed to user and integration connection; source versions preserve fingerprints. Existing audit findings and recommendations already provide finding/recommendation anchors. Do not create parallel copies of these objects.

The source records currently support QuickBooks `Account`, `Invoice`, `Bill`, and `Purchase`. That does not yet establish a full AP model. Receipt evidence, purchase-order line matching, vendor master history, approval chains, payment application, and payment status must be mapped only when actually present in provider data. Missing facts remain unknown, not inferred.

## Proposed minimal additive model

All proposed tables are in `public` only if the app requires Data API access; otherwise prefer a private schema after checking existing app access patterns. Every tenant-owned row carries `user_id`. Every relationship to an existing tenant-owned parent must enforce tenant equality through composite unique keys and composite foreign keys, not just matching UUIDs in application code.

1. `operational_entities`: canonical AP entities (vendor, department, workflow, approval step, purchase order, receipt, invoice/payment reference). Include `user_id`, `entity_type`, provider/external key, canonical key, display label, source provenance, first/last observed timestamps, and active/superseded state. Do not store unnecessary personal data.
2. `operational_relationships`: typed, directed edges between entities (invoice-from-vendor, invoice-for-PO, PO-received-by, workflow-owned-by-department, approval-step-precedes). Enforce same-tenant endpoints; store source evidence and valid-time interval. Avoid a polymorphic FK without integrity enforcement.
3. `recommendation_events`: append-only lifecycle events anchored to existing `audit_recommendations`; event types: identified, evaluated, presented, accepted, rejected, deferred, needs_evidence, modified, implemented, measured, verified, monitored. Store actor type/id, event time, idempotency key, evidence references, and event schema version. Current status is derived from events; never overwrite history.
4. `customer_objectives`: customer-stated outcomes, priority weights, time horizon, hard constraints, effective dates, and approval provenance. A hard constraint is a veto, not a score penalty.
5. `automation_readiness_assessments`: versioned assessments of repetition, standardization, data quality, risk, reversibility, authorization, and expected benefit. Store raw dimension scores, evidence, model/rubric version, blockers, reviewer, and decision. A weighted score cannot override authorization, safety, or compliance gates.
6. `improvement_interventions`: one approved action with owner, plan, actual action, actual resolution minutes, disposition, implementation timestamps, linked recommendation/ticket, and idempotency. Distinguish not_attempted, failed, partial, implemented, and verified; a resolved ticket is not proof of benefit.
7. `improvement_measurements`: immutable period observations tied to a predeclared measurement plan; baseline, initial outcome, follow-up, recurrence, side effects, method, sample size, confidence, and inconclusive reason. Support sustained, partially_sustained, reversed, and inconclusive without treating missing data as success.
8. `financial_evidence_entries`: immutable, currency-specific, period-specific evidence facts (observed spend, duplicate exposure, realized cash impact, verified savings, cost avoidance) with amount in integer minor units, currency, sign, calculation version, confidence, and verification status. Estimates and realized outcomes are separate types.
9. `financial_evidence_sources`: bridge from each ledger entry to exact existing `integration_source_record_versions` and/or audit evidence. A financial claim is not verified unless all required source records, calculation method, period and currency reconcile.

## Invariants / safety rules

- No cross-tenant references: composite tenant FKs for all new parent-child and graph edges.
- RLS enabled on every exposed table; explicit `TO authenticated` ownership policies using `(select auth.uid()) = user_id`; no client write policy unless the product explicitly needs it.
- Service-role and SECURITY DEFINER paths must derive and validate tenant ownership server-side. Never trust a submitted user_id, JWT user_metadata, or a model-supplied tenant ID.
- Append-only evidence/event tables: revoke UPDATE/DELETE from client roles; use superseding/correction events. If privileged maintenance requires mutation, audit it.
- Idempotency keys are unique within tenant and event type/source scope. Duplicate ingestion must be safe.
- Use NUMERIC for calculations and integer minor units for persisted currency amounts; never sum different currencies without an explicit FX source, rate timestamp, and conversion method.
- Financial ledger entries include source version IDs, not only mutable source-record IDs.
- No automatic payment, approval, vendor master change, or other irreversible action in this vertical slice. Human authorization remains explicit.
- Keep raw provider payload access restricted; minimize PII and avoid copying unnecessary names/emails into graph labels.
- Use effective-time and observed-time fields to distinguish when something was true from when RunAudit learned it.
- Record algorithm/rule/model versions and deterministic inputs so a finding can be reproduced.
- No AI-generated inference is promoted to verified fact without source evidence and an explicit verification path.

## AP benchmark contract

The deterministic synthetic benchmark is generated by `scripts/generate-ap-reference.mjs`. It covers 12 monthly periods and contains both clean records and seeded, explicitly labelled exception cases. It is synthetic only; it is not a substitute for customer data or provider integration validation.

Required truth labels include duplicate_invoice, po_amount_mismatch, missing_receipt_evidence, approval_bottleneck, overdue_payment, vendor_master_exception, and clean. The fixture must include evidence availability flags so tests can distinguish a true exception from an unobservable condition.

## Acceptance gates

1. Dataset reproducibility: identical seed/config produces byte-identical output.
2. Data quality: unique source IDs, valid dates, valid currencies, nonnegative amounts, valid references, and explicit known/unknown values.
3. Evidence traceability: every asserted finding links to one or more exact source record versions.
4. No unsupported conclusions: missing receipt/approval/payment data yields unknown or needs_evidence, not a fabricated exception.
5. Financial accuracy: amounts reconcile by currency and reporting period; duplicate exposure is not booked as realized savings.
6. Root-cause discrimination: vendor master, PO/receipt, and approval bottlenecks are separate causes.
7. Recommendation accountability: every lifecycle transition is append-only and actor-attributed.
8. Outcome integrity: baseline and follow-up are predeclared; ticket closure alone cannot mark sustained.
9. Tenant isolation: adversarial tests attempt cross-user graph edges, source links, event writes, and privileged API access.
10. Repeatability: two consecutive reporting periods pass with reproducible results; this is a minimum vertical-slice proof, not long-term persistence proof.

## Customer-specific learning and model governance

RunAudit's learning advantage should first be customer-specific and evidence-grounded:
- Build a tenant-scoped operational memory from that customer's source versions, findings, accepted/rejected recommendations, interventions, outcomes, and recurrence.
- Learn customer-specific baselines, seasonality, vendor behavior, workflow bottlenecks, risk tolerances, and objective preferences only from authorized customer data.
- Store the feature/measurement definitions, model/rule version, input lineage, confidence calibration, and evaluation outcomes used for each recommendation.
- Separate observed facts, deterministic calculations, statistical signals, and generative hypotheses in both storage and customer-facing explanations.
- A model may propose a root cause or action, but it cannot promote the proposal to verified fact, financial saving, or completed intervention without independent evidence and required approval.
- Cross-customer learning is opt-in, contractually authorized, privacy-reviewed, de-identified, and tested against re-identification risk. Never train or tune a shared model on identifiable customer data by default.
- Support tenant data export, correction, retention, and deletion obligations without silently breaking the provenance chain; retain only what is legally and contractually required.
- Evaluate drift and calibration per tenant and across permitted cohorts. Monitor false positives, false negatives, abstention rates, evidence coverage, recommendation usefulness, and realized outcomes—not model fluency.

The Intelligence Quality Score is an internal quality-control instrument, not a composite vanity metric. Report its dimensions separately and expose denominators, sample sizes, and uncertainty. A high score must not conceal a critical failure in evidence integrity, tenant isolation, or financial verification; these are hard release gates.

## Evidence confidence contract

Evidence confidence is not a model's subjective confidence alone. Each finding should carry:
- source authority and source version;
- completeness and freshness;
- independent corroboration count;
- reconciliation status;
- deterministic rule/calculation version;
- missing-data and ambiguity flags;
- reviewer/verification state.

Use explicit states such as observed, corroborated, calculated, inferred, disputed, and unverified. Financial claims can be marked verified only through a documented verification method and authorized review. If source coverage is insufficient, abstain and ask for evidence rather than filling gaps.

## Explicitly out of scope

- Production database changes, public website changes, pricing/Stripe changes.
- A full graph UI, 3D digital twin, generic autonomous agent framework, or early-warning dashboard.
- Automatic AP payments or approval execution.
- Claims of competitor uniqueness, customer savings, or production certification before measured proof.

## Next design gate

Before authoring migration SQL, reconcile this RFC with complete TEST migration history, application queries/server actions/workers, all relevant RLS policies, trigger/function dependencies, and provider payload contracts. Then produce a migration diff and adversarial security tests for review. No DDL should be applied merely because this RFC exists.
