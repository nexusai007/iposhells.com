# RunAudit Free Proof of Value — Product and Engineering Specification

Status: approved product direction; implementation proposal, not yet released.

## Objective

Create a one-time, limited, self-service Proof of Value (PoV) that lets a qualified prospective company see a useful sample of RunAudit's current CSV screening capability before purchasing. It is an acquisition experience, not a free subscription, trial, consulting engagement, or substitute for paid packages.

The ordinary journey must require no employee approval, manual data handling, manual report preparation, or support intervention:

1. Visitor reads scope, privacy, retention, and limitations.
2. Visitor submits company details and a business email.
3. Email ownership is verified before eligibility is reserved.
4. Server derives a privacy-preserving company identity key.
5. An atomic database claim reserves the single company entitlement.
6. Customer uploads one supported CSV within the PoV limits.
7. A restricted screening job runs automatically.
8. A private report is generated and delivered automatically.
9. Customer sees a clear upgrade route to existing paid packages.
10. Source data and temporary artifacts are deleted on the disclosed retention schedule.

## Non-negotiable commercial and release boundaries

- Preserve the current public-site design and visual identity; introduce the offer using existing design components.
- Preserve all existing paid packages, all existing Stripe LIVE Payment Links, prices, intervals, checkout routes, subscription logic, and terms.
- Do not create a free subscription, free paid-account tier, Stripe trial, or card requirement.
- Do not change paid upload authorization. The existing paid upload endpoint continues to require an active paid subscription.
- No access to paid integrations, recurring optimization, paid workflow entitlements, or full audit features through PoV.
- Do not advertise the offer until the isolated TEST journey passes and privacy/retention copy is published.
- No production migration or release from this specification alone.

## One-time company identity and abuse resistance

Email uniqueness is insufficient. The entitlement is company-scoped, not email-scoped.

### Strong identity signals

1. Verified business email domain: primary company key for non-public email domains.
2. Verified phone: secondary corroborating signal; store only a keyed HMAC/fingerprint where feasible.
3. Normalized legal/company name and declared website domain: corroborating signals, not standalone proof.
4. Risk signals: rate-limited IP/network and privacy-preserving device signal. Use only for abuse scoring/rate limits, never as sole permanent identity proof.

Public email providers (Gmail, Outlook.com, Yahoo, etc.) must not be treated as a verified company domain. For those applicants, require an additional company-control verification route (e.g. domain DNS/email challenge or other approved company verification). Do not silently let changing an email address create a new entitlement.

### Privacy-preserving identity

- Normalize domains using lowercase, IDNA conversion, trim trailing dot, and reject malformed/public-suffix-only values.
- Keep raw company contact information only where needed for the account and report delivery, under the published privacy policy.
- Store keyed HMAC fingerprints for eligibility matching, using a server-only secret. Never use a plain unsalted hash of phone/email as an anonymization mechanism.
- Version the fingerprint key and support a controlled re-key migration. Do not expose identity keys to clients.
- Do not store raw IP addresses or device fingerprints indefinitely. Apply short, disclosed abuse-prevention retention and access controls.
- Do not collect government IDs, payment cards, or sensitive personal data for this low-value offer.

### Company matching and exceptions

- A normalized, verified company domain can claim one PoV.
- Aliases/subdomains should map to the same registrable domain where public-suffix parsing is reliable; document exceptions for subsidiaries/franchises that have genuinely separate legal entities.
- Company name alone is not enough to block a legitimate unrelated company with a similar name.
- A person using a new email at the same verified company domain is blocked from a second sample.
- A different email plus the same verified domain is blocked.
- A free-email applicant must prove control of the claimed company/domain before a claim is granted.
- Ambiguous cases receive an automated self-service verification route or a polite ineligibility message. Never create a manual approval queue.
- Rate limits and device/IP risk checks reduce automated mass abuse but must not permanently block shared corporate networks or legitimate users.

## PoV scope and limits (initial defaults)

- One successful PoV claim per verified company.
- One source CSV and one report per claim.
- Maximum 500 data rows, 50 columns, and 5 MB.
- CSV only; reject archives, macros, executables, and unsupported content types.
- Run only the current deterministic checks that are safe and supported: missing-value profile, exact duplicate rows, recognized status exceptions, and date freshness.
- Findings are screening signals, not root-cause diagnoses.
- No financial reconciliation, compliance certification, legal conclusions, verified savings, integration access, writebacks, remediation execution, recurring monitoring, or multiple report reruns.
- If the current audit engine's parser/limits differ, implement an explicit PoV-specific validation layer before parsing; never weaken paid controls.
- Report labels the analysis as a limited preliminary sample and explains checks, thresholds, limitations, and missing context.
- A clean result must not imply the business is compliant or free of risk.

## Atomic claim and concurrency safety

Use a dedicated PoV entitlement table, separate from subscriptions and paid entitlements. Required fields include:
- id, created_at, claimed_at, status (reserved/verified/processing/completed/expired/blocked)
- identity_key_version, company_domain_fingerprint (unique), optional phone_fingerprint, company_name_fingerprint
- applicant_user_id nullable until account linking is designed; verified_email_domain; verification_method
- upload_asset_id, audit_run_id, report_id, completed_at, expires_at
- minimal abuse metadata and retention/deletion state

Database requirements:
- Unique constraint on the company-domain fingerprint for active and consumed entitlements.
- Atomic SECURITY DEFINER or service-role-only claim function with strict search_path, validation, and grants revoked from anon/authenticated.
- Idempotency key on claim request; concurrent submissions must result in exactly one reservation.
- A failed or abandoned upload must not create multiple usable claims. Define whether a claim is consumed at verified reservation or successful report delivery; default: reserve after verification, allow one automatic retry of the same claim for technical failure, never a second distinct sample.
- Unique linkage prevents two simultaneous accounts from consuming the same company entitlement.
- All state transitions append an audit event; client cannot directly mutate eligibility status.
- Tests cover duplicate email, alternate email same domain, subdomain alias, concurrent claims, retries, public email providers, phone mismatch, shared IP, and key rotation.

## Upload, processing, report, and cleanup

- Use a separate PoV upload API and storage namespace/bucket prefix with independent server-side authorization and limits.
- Require verified applicant session or a single-use, short-lived, signed claim token bound to the claim and account.
- Verify CSRF/origin and request size; validate file signature/content, CSV parse, encoding, row/column limits, and malformed/oversized records.
- Never trust client-supplied company identity or eligibility status.
- Reuse the deterministic audit engine only behind a PoV wrapper that enforces the smaller limits and redacts unnecessary data.
- Persist only the minimum evidence needed for the report.
- Store reports privately; authorize download against the claim owner and claim ID; no public bucket or guessable URL.
- Deliver report link by verified email and display it in the self-service page.
- Retry transient failures idempotently; expose safe retry/status to the customer. Never require a person to repair an ordinary failed sample.
- Retention policy must state exact periods before launch. Recommended starting policy: delete raw uploaded CSV and temporary processing artifacts within 7 days of report delivery; retain the minimal eligibility fingerprint and claim audit record only as long as disclosed and legally justified. Reports should have a clearly disclosed expiry; customer-requested deletion route must be supported.
- Add scheduled cleanup with observable completion/failure metrics and automated tests.

## Trust and customer-facing disclosures

Before upload, disclose:
- one sample per verified company;
- 500 rows / 50 columns / 5 MB;
- CSV only;
- exact retention and deletion periods;
- report scope and limitations;
- whether report is emailed and how it is accessed;
- no card, no paid subscription, no free trial;
- how company identity is used to prevent repeat claims;
- privacy contact and self-service deletion process.

Do not claim that uploads are never used for model training unless the actual data-processing configuration and contractual policy support that statement. No broad AI claim should be added to this limited deterministic CSV feature.

## Automated acceptance criteria

### Eligibility
- New verified company domain can claim once.
- Second email at same domain cannot claim again.
- Different email alias at same company cannot claim again.
- Public email cannot claim without company-control verification.
- Two concurrent claim attempts create exactly one entitlement.
- Shared IP alone does not block an unrelated company.
- Repeated attempts are rate-limited without exposing whether a specific company is registered.

### Journey
- New prospect completes verification, claim, CSV upload, screening, report generation, private report retrieval, and upgrade CTA without staff involvement.
- No card details or paid subscription required.
- PoV cannot access paid endpoints or paid entitlements.
- Existing paid customers continue using the paid upload flow unchanged.
- Upload/report failures recover idempotently without duplicate claims or reports.
- Data deletion executes on schedule and failures are observable.

### Security and reliability
- Cross-tenant and cross-claim report access denied.
- Guessing IDs or changing claim IDs does not disclose data.
- Unauthenticated claim/upload/report requests denied.
- Client cannot change claim status or limits.
- Rate limits work across server instances.
- Storage is private and cleanup is verified.
- RLS, service-role boundaries, signed tokens, webhook/payment paths, and existing paid checkout regression tests remain green.

## Commercial measurement and $2M–$6M ARR ambition

Treat $2M–$6M ARR as a strategic target, not a forecast or guarantee. Measure:
- qualified visitors, PoV starts, verification completion, successful report delivery
- report-to-paid conversion by segment/package
- acquisition cost per qualified sample and per paid customer
- processing/storage/email cost per sample and abuse rate
- time to first useful finding
- gross margin, churn, net revenue retention, expansion, and verified customer outcomes

Illustrative subscription customer counts at the current monthly list prices, before discounts, taxes, churn, or mix effects:
- At $249/month: approximately 670 customers for $2M ARR; 2,009 for $6M ARR.
- At $699/month: approximately 239 customers for $2M ARR; 715 for $6M ARR.
- At $1,199/month: approximately 139 customers for $2M ARR; 417 for $6M ARR.

These are arithmetic illustrations, not a sales forecast. The actual plan must model customer mix, annual billing, churn, discounts, gross margin, sales capacity, and acquisition economics.

## Delivery sequence

1. Implement schema, identity normalization/fingerprinting, atomic claim RPC, and unit tests.
2. Implement verification and self-service claim UI.
3. Implement isolated PoV upload validation and deterministic screening wrapper.
4. Implement private report delivery and transactional email.
5. Implement cleanup, deletion, abuse controls, observability, and customer-safe recovery.
6. Run isolated TEST end-to-end and concurrency/security suites.
7. Preview review, privacy/terms review, then explicit production release approval.

Do not merge or advertise the offer until all critical acceptance criteria pass.
