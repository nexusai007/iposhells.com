-- Versioned, customer-approved labor baselines for evidence-backed RunAudit estimates.
-- Baselines are append-only: changes create a new version and preserve prior calculations.
create table if not exists public.customer_labor_baselines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  version integer not null check (version > 0),
  loaded_hourly_rate numeric(14,4) not null check (loaded_hourly_rate > 0),
  average_review_minutes numeric(10,2) not null check (average_review_minutes > 0),
  eligible_review_percent numeric(5,2) not null check (eligible_review_percent between 0 and 100),
  potential_avoidable_percent numeric(5,2) not null check (potential_avoidable_percent between 0 and 100),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  baseline_source text not null check (length(trim(baseline_source)) between 3 and 500),
  measurement_period_start date not null,
  measurement_period_end date not null,
  approval_status text not null default 'draft' check (approval_status in ('draft','approved')),
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  supersedes_baseline_id uuid,
  created_at timestamptz not null default now(),
  constraint customer_labor_baselines_period_check check (measurement_period_end >= measurement_period_start),
  constraint customer_labor_baselines_approval_check check (
    (approval_status = 'approved' and approved_by is not null and approved_at is not null)
    or (approval_status = 'draft' and approved_by is null and approved_at is null)
  ),
  constraint customer_labor_baselines_user_version_unique unique (user_id, version),
  constraint customer_labor_baselines_id_user_unique unique (id, user_id),
  constraint customer_labor_baselines_supersedes_tenant_fk
    foreign key (supersedes_baseline_id, user_id)
    references public.customer_labor_baselines(id, user_id)
    on delete set null (supersedes_baseline_id)
);
create index if not exists customer_labor_baselines_user_version_idx
  on public.customer_labor_baselines(user_id, version desc);
alter table public.customer_labor_baselines enable row level security;
create policy "Customers read their own labor baselines"
  on public.customer_labor_baselines for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.customer_labor_baselines from anon, authenticated;
grant select on public.customer_labor_baselines to authenticated;
grant all on public.customer_labor_baselines to service_role;
