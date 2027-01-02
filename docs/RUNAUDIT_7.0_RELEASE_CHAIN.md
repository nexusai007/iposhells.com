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


## 2027-01-02 — Current-head verification and checkout recovery correction

- Current PR #63 head at this verification snapshot: `ed72d2afec060be63f2c261d8098955987746720`; base is PR #62 at `159fa367b0bef86a749b243812b2e92731c733f1`. PR #63 remains open and draft; GitHub reports mergeable.
- Exact-head 7.0 workflow run `53303423362` was queued at the time of this addendum. Do not reuse earlier green results as proof for this newer code.
- Vercel Preview deployment `dpl_EfnPd6pwqAgYiPUXbA7forgqFjWW` was building from the exact same head. Earlier READY deployment `dpl_G4as5os2wTiyLpCpBFKCoJWy9hUk` was on prior head `26d3eb21354d7c15a9fe2f65777fc4ab7ede102b`.
- Found and corrected a guest checkout cancellation mismatch: the checkout return page previously called the legacy account-bound cancellation endpoint, which rejects unauthenticated visitors. Added a guest cancellation endpoint that checks same-origin requests, matches the Stripe Session to the durable purchase/email/mode/reference, refuses completed payments, expires only the matching open unpaid Session, and conditionally closes the pending purchase. The Stripe cancel URL now returns the Session ID.
- Found and corrected a stale-session lock: the guest checkout API previously compared package choice before checking Stripe's one-hour Session expiry, while its database retention window was 24 hours. It now retrieves the authoritative Session first, preserves/resumes open or completed sessions, and expires a genuinely expired Session before allowing a new package selection.
- Added source-contract regression assertions for guest cancellation and abandoned-session expiry recovery. These are source-level tests; provider-backed browser checkout remains outstanding.
- Vercel Preview branch configuration: branch-specific Supabase URL and publishable key point to isolated TEST project `bylzhmpcsyexhibfzcmx`; `STRIPE_EXPECTED_MODE=test`; branch-specific `NEXT_PUBLIC_SITE_URL` matches the stable 7.0 branch alias; branch-specific webhook secret is sensitive. Shared Preview `STRIPE_SECRET_KEY` and `SUPABASE_SERVICE_ROLE_KEY` entries exist but their secret values are not exposed by the connected Vercel interface, so their account/project identity cannot be independently attested here.
- No 7.0 branch-specific Intuit credentials or notification delivery provider configuration are present. QuickBooks continuous monitoring remains disabled/deferred. Notification preference APIs exist, but provider delivery/cooldown/delivery-status behavior is not yet certified.
- The 7.0 workflow manifest and CI do not certify the six completed hosted TEST checkout paths, verified account claim, authenticated two-tenant upload/private-PDF journey, notification delivery or real QuickBooks OAuth. Those remain external release gates.
- No Production deployment, Production Supabase migration, LIVE Stripe object, price, tax setting or customer entitlement was changed.
