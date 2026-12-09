-- One server-generated reference binds a signed-in user to one approved Stripe Payment Link.
create table if not exists public.pending_checkouts (
  id uuid primary key default gen_random_uuid(),
  client_reference_id text not null unique,
  request_key text not null,
  price_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  package_id text not null check (package_id in ('core-ops-controls','finance-data-governance','enterprise-suite')),
  billing_interval text not null check (billing_interval in ('month','year')),
  payment_link_id text not null,
  expires_at timestamptz not null,
  stripe_checkout_session_id text unique,
  stripe_subscription_id text unique,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.pending_checkouts enable row level security;
revoke all on public.pending_checkouts from anon, authenticated;
grant all on public.pending_checkouts to service_role;

create index if not exists pending_checkouts_user_id_idx
  on public.pending_checkouts(user_id);
create index if not exists pending_checkouts_expiry_idx
  on public.pending_checkouts(expires_at);
create unique index if not exists pending_checkouts_user_request_key_idx
  on public.pending_checkouts(user_id, request_key);
create unique index if not exists pending_checkouts_one_unfinished_per_user_idx
  on public.pending_checkouts(user_id) where completed_at is null;
