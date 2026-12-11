-- Additive migration: retain existing subscription and webhook records.
-- Run only after the existing initial billing migration has been applied.
alter table public.subscriptions
  add column if not exists package_id text,
  add column if not exists plan_name text;

create index if not exists subscriptions_package_id_idx
  on public.subscriptions(package_id);

-- New subscriptions are paid immediately. Legacy trial columns are retained
-- for compatibility and are written as NULL by the updated webhook.
