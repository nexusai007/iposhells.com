RunAudit database migrations

This repository now stores additive Supabase SQL migrations under `supabase/migrations/`. Apply and verify them against the isolated RunAudit TEST project first. Do not apply these migrations to Production without a separately approved release gate. Production project ref: `fgircirgxzwvpydvjzzh`; isolated TEST project ref: `bylzhmpcsyexhibfzcmx`.

All customer-facing site design, LIVE Stripe configuration, pricing, and production data are outside the scope of these migrations.
