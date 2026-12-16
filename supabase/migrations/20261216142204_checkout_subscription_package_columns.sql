alter table public.subscriptions
  add column if not exists package_id text,
  add column if not exists plan_name text;

alter table public.subscriptions
  add constraint subscriptions_package_id_valid
  check (package_id is null or package_id in (
    'core-ops-controls',
    'finance-data-governance',
    'enterprise-suite'
  )) not valid;

alter table public.subscriptions
  validate constraint subscriptions_package_id_valid;;
