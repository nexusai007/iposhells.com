# RunAudit 6.0 release evidence ledger

## Latest verification addendum — 2026-12-31

- Latest branch head at verification: `badf7e6ea66889d4cecea47ade83aa550f27c37f`.
- Exact-head Vercel deployment is READY: https://iposhells-site-33tqib4gy-richs-projects-bbfddc43.vercel.app
- Exact-head GitHub Actions PDF quality workflow completed successfully (run 52818243029), including the complete automated test suite, production build, and Poppler render/inspection step.
- All 8 synthetic fixtures rendered into 26 PNG page images: original 30-record assessment (3), zero findings (3), missing labor baseline (3), negative measured savings (3), overlapping findings (3), large assessment (5), long customer name/description (3), and Unicode/currency (3). Layout bounds and workflow checks passed.
- I inspected the fresh exact-head page-one image. The confidentiality label and Executive Decision Brief heading are now visibly separated; the previous crowding defect is corrected.
- Exact-head PDF artifact: https://github.com/nexusai007/iposhells.com/actions/runs/52818243029/artifacts/18268048673
- `pdffonts` still reports Helvetica and Helvetica-Bold as unembedded Type 1 fonts. Font embedding remains open.
- The branch contains `public/run-logo.jpg` and `public/runaudit-logo.webp`, but the custom PDF generator does not yet place the supplied gold RA mark in the PDF. Logo integration remains open.
- PR #62 is open and draft; GitHub reports it mergeable/clean, 105 commits ahead and 0 behind its 5.0 foundation base. It remains intentionally unmerged and is not a production deployment.

Updated: 2026-12-31

## Latest verification addendum — 2026-12-31

- Current isolated development branch head at ledger update: `c41deea946fa68e0cd90053b1f9c7d7a5271da9a`.
- Latest Vercel preview for this head is READY: https://iposhells-site-3e4jcret1-richs-projects-bbfddc43.vercel.app
- The preceding code head `89af6804fd9e87735997512e2fbd8ed4ba0c9a64` passed the complete RunAudit 6.0 PDF quality workflow (run 52982621463): full automated test suite, production bundle build, all eight golden fixture PDF renders, and page-bound checks.
- The 89af exact-head PDF artifact is available at https://github.com/nexusai007/iposhells.com/actions/runs/52982621463/artifacts/18337561655. It contains eight fixture PDFs and 26 rendered page images. I inspected the second and third pages of the original 30-record fixture after the spacing adjustment; the table-to-section gap is visibly improved and the full test/build/render workflow passed.
- A first attempt to add a larger table gap made the one-page executive brief overflow and failed two upload rollback tests. That failed commit was not retained as the release candidate. The correction now applies the larger gap only on subsequent action/appendix pages; the 89af workflow passed.
- The current head changes only the labor-baseline migration filename to match the already-applied isolated migration version. The SQL content is unchanged. Vercel reports the current head READY; the exact-head GitHub workflow run 52982849421 is queued/pending at the time of this update.
- Isolated Supabase migration history records `20261230165519_versioned_customer_labor_baselines`; the repository now uses that same migration version. Production migration history does not yet contain the 6.0 labor-baseline migration, and no production migration has been applied.
- PDF inspection still reports Helvetica and Helvetica-Bold as unembedded Type 1 fonts. Compatible font embedding remains open.
- The generated PDF still does not include the supplied official gold RA logo. Logo integration remains open.
- The visual workflow renders all pages and checks layout bounds/content, but the fixture README explicitly records that approved reference-PDF pixel comparison is pending. Human-approved visual baseline remains open.
- The isolated and production Supabase security advisors both report leaked-password protection disabled. No Auth setting was changed.
- Actual authenticated customer upload, PDF download, separate-session cross-tenant denial, rollback timing, and delivered operational alert verification remain open.
- PR #62 remains open and draft, based on `feat/ap-intelligence-vertical-slice-2026-12-23`; it is not merged and is not a production release.

Updated: 2026-12-31

## Prior implementation addendum — 2026-12-30

- Current verified development commit: `853d49adc4902a303c4fd95a2aedd591f0597de3`.
- Exact-commit Vercel Preview deployment: https://iposhells-site-mv3qxxpcw-richs-projects-bbfddc43.vercel.app — READY.
- Exact deployment build ran the complete `npm test` suite: **232 passed, 0 failed**; production build completed.
- A page-one visual inspection of the prior rendered artifact found the confidentiality masthead and Executive Decision Brief heading too close. Added vertical separation and a regression assertion; the corrected assertion now passes in the exact-commit build.
- The 8-fixture PDF artifact previously inspected confirms all eight variants rendered, including the large appendix (5 pages). `pdffonts` inspection confirms the current renderer still uses unembedded Helvetica Type 1 and Helvetica-Bold Type 1; font embedding remains open.
- The official gold RA logo asset was found in the user's Library and inspected. It has not yet been integrated into the PDF.
- The exact-head build confirms the recent financial reconciliation, failure-alert policy, and masthead-spacing changes compile and pass the full automated suite.
- The later exact-head GitHub Actions workflow on `badf7e6` ran the separate Poppler page-render workflow successfully; see the latest verification addendum above.

Updated: 2026-12-30
Scope: isolated development branch and isolated Supabase test project only.
Production: not deployed or modified.

## Source and preview evidence

- Pull request: https://github.com/nexusai007/iposhells.com/pull/62
- Branch: `feat/runaudit-6-executive-standard-2026-12-30`
- Latest exact-head preview: https://iposhells-site-33tqib4gy-richs-projects-bbfddc43.vercel.app
- Earlier exact-code preview: https://iposhells-site-mv3qxxpcw-richs-projects-bbfddc43.vercel.app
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
