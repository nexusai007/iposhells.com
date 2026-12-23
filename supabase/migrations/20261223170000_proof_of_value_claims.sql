-- One-time, company-scoped RunAudit Proof of Value eligibility.
-- Private service-role-only table; no client policies or grants.
create table if not exists public.proof_of_value_claims (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_name text not null check (char_length(company_name) between 2 and 160),
  company_domain text not null check (char_length(company_domain) between 3 and 253),
  company_domain_fingerprint text not null unique,
  identity_key_version smallint not null default 1,
  status text not null default 'reserved' check (status in ('reserved','verified','processing','completed','expired','blocked')),
  verification_method text not null default 'verified_business_email',
  upload_asset_id uuid,
  audit_run_id uuid,
  report_id uuid,
  completed_at timestamptz,
  expires_at timestamptz not null default now() + interval '30 days',
  retention_deleted_at timestamptz
);
create index if not exists proof_of_value_claims_user_idx on public.proof_of_value_claims(user_id,created_at desc);
alter table public.proof_of_value_claims enable row level security;
revoke all on public.proof_of_value_claims from anon, authenticated;
grant all on public.proof_of_value_claims to service_role;
