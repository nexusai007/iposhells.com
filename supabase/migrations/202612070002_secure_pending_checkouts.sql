-- Secure one-time references that bind a signed-in Run Audit account to a Stripe Payment Link checkout.
create table if not exists public.pending_checkouts (
  id uuid primary key default gen_random_uuid(),
  client_reference_id text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  package_id text not null,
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
