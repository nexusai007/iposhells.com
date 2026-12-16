-- Historical primary-key adjustment for the one-time operational recovery snapshot.
-- Snapshot tables and customer data are intentionally excluded from fresh environment migrations.
-- This no-op preserves migration-history alignment without recreating or copying production customer data.
select 1;
