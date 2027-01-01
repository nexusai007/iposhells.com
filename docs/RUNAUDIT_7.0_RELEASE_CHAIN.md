# RunAudit 7.0 — Release chain and certification record

Status date: 2027-01-01

## Branch ancestry

The release branches are synchronized to the current mainline ancestry without merging any feature branch into Production:

- 5.0 base: `feat/ap-intelligence-vertical-slice-2026-12-23`
- 6.0 base: `feat/runaudit-6-executive-standard-2026-12-30`
- 7.0 candidate: `feat/runaudit-7-build-package-1-2027-01-01`

Mainline synchronization commits preserve each release branch's own tree and include the updated parent branch as a merge parent. This avoids force-rewriting feature history and keeps the 5.0 → 6.0 → 7.0 dependency chain explicit.

## 7.0 candidate scope

Build Package 1 covers visitor-first guest checkout and safe account claiming, customer value summary and financial evidence drill-down, notification preference controls and release-manifest generation. QuickBooks continuous monitoring and autonomous financial actions remain disabled.

## Isolated TEST database

Only Supabase project `bylzhmpcsyexhibfzcmx` receives the 7.0 migrations:

- `20270101153631_runaudit_7_guest_purchases`
- `20270101154200_runaudit_7_notification_controls`
- `20270101154527_runaudit_7_guest_purchase_email_uniqueness`

Production Supabase project `fgircirgxzwvpydvjzzh` has not received any 7.0 migration.

## Latest pre-synchronization verification

Candidate tree at commit `9d4c91d701da8d3911ea32b22ddbd81af45a8929` passed 250 automated tests, TypeScript and production build. The exact-commit release manifest was generated and uploaded as a workflow artifact. The Vercel Preview deployment for that tree reached READY.

The branch ancestry synchronization changes commit identity, not application source files. CI and Vercel must be rechecked on the resulting 7.0 branch head before treating this record as current.

## External certification gates still required

- Branch-specific Stripe TEST secret and webhook signing secret.
- Isolated TEST Supabase service-role key for 7.0 Preview.
- Six completed TEST card journeys (three packages × monthly/annual), signed webhook reconciliation and confirmed-email account claim.
- Two-customer tenant-isolation run against the deployed app.
- End-to-end signup, email confirmation, password recovery, upload and private report ownership checks.
- Notification provider delivery, cooldown, deduplication and delivery-status tests.
- QuickBooks Sandbox OAuth, synchronization and signed webhook replay before advertising continuous monitoring.
- Migration rollback and full backup/restore rehearsal.
- Review/resolve Supabase leaked-password protection warning without an unapproved paid-plan change.

No LIVE Stripe payment links, prices, tax settings, Production migrations or Production deployment are changed by this candidate. Production promotion remains on hold until the external gates are proven.
