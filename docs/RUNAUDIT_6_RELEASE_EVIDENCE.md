# RunAudit 6.0 release evidence ledger

Updated: 2026-12-30
Scope: isolated development branch and isolated Supabase test project only.
Production: not deployed or modified.

## Source and preview evidence

- Pull request: https://github.com/nexusai007/iposhells.com/pull/62
- Branch: `feat/runaudit-6-executive-standard-2026-12-30`
- Last fully observed READY preview before the current in-flight changes: `c3b518658efe47400a25fda39625dafa4d2fa20c`
- Preview URL: https://iposhells-site-juq9ycvc2-richs-projects-bbfddc43.vercel.app
- Vercel build completed and deployment reached READY; the Vercel build command includes `npm test && next build`.
- The subsequent commit `5868de415fbce3f1df16761b63bbdd1d0480e1e4` adds net financial outcome data to the shared report/dashboard payload and requires its own green deployment before it is accepted.

## Automated coverage

- The 6.0 workflow renders the eight synthetic golden fixture variants, generates PDFs, converts every page to PNG, checks text extraction, page bounds, and content markers.
- The fixtures are useful layout regression tests, not a substitute for a customer-authenticated upload. The fixture renderer constructs report sections directly; it does not invoke the authenticated upload route or produce a customer-generated report.
- Net financial benefit tests cover positive outcomes, negative outcomes, missing required evidence, and source-version reuse.
- Report failure alert policy tests cover below-threshold, threshold, and invalid counts.
- Existing tenant query tests verify user-scoped report, ticket, and finding lookups.

## Isolated database verification

Project: `RunAudit-Isolated-Test` (`bylzhmpcsyexhibfzcmx`), status ACTIVE_HEALTHY, PostgreSQL 17.

- Migration `20261230165519_versioned_customer_labor_baselines` is present in the isolated project's migration history.
- `customer_labor_baselines` exists with RLS enabled.
- RLS is enabled on `audit_runs`, `audit_findings`, `executive_reports`, `operational_tickets`, `financial_evidence_entries`, and `financial_evidence_sources`.
- Authenticated-role queries were run for three existing isolated test tenants inside transactions that were rolled back.
- Results were tenant-scoped: tenant A saw 1 audit run, 1 report, 2 findings, 2 tickets; tenant B saw 1 audit run, 1 report, 6 findings, 6 tickets; tenant C saw 4 audit runs, 4 reports, 12 findings, 12 tickets. No tenant saw another tenant's rows.
- These SQL tests exercise the actual database RLS policies, but do not prove browser-session authentication or end-to-end private file download.
- Supabase security advisor still reports leaked-password protection disabled in this isolated project. This remains a security hardening item; no production Auth setting was changed.

## Release gates still open

1. PDF fonts are still standard unembedded Helvetica Type 1 fonts. A compatible embeddable font package/file and renderer integration are still required.
2. The supplied RunAudit RA gold logo artwork was located in the Library and visually inspected, but it is not yet embedded in the generated PDF.
3. An approved reference PDF and human-approved page-by-page visual baseline have not been established.
4. No real authenticated customer upload has yet been completed against the preview and its generated report downloaded and checked.
5. Actual rollback timing and repeated-failure operational alert delivery have not been rehearsed. The current code writes failure/threshold events to `automation_events`; it does not by itself prove that an operator notification was delivered.
6. Migration compatibility was checked on the isolated test project for the versioned labor-baseline migration. Full migration/rollback rehearsal against the complete isolated release candidate remains required.
7. Net financial reconciliation is implemented in code and unit-tested, but real customer evidence for realized savings, incremental costs, and RunAudit fees has not been supplied. The correct customer-facing status remains Not established until it exists.

## Production protection

No production deployment, live Stripe pricing/payment link, webhook, customer entitlement, customer data, or production database setting was changed as part of this work. PR #62 remains open and unmerged. Final production release requires all five gates to pass and explicit customer approval.
