-- Durable audit trail for Stripe subscription charge disputes, refunds and fraud warnings.
create table if not exists public.stripe_risk_events (
  id uuid primary key default gen_random_uuid(),
  stripe_event_id text not null unique,
  event_type text not null check (
    event_type in (
      'charge.dispute.created',
      'charge.refunded',
      'radar.early_fraud_warning.created'
    )
  ),
  user_id uuid references auth.users(id) on delete set null,
  stripe_charge_id text,
  stripe_customer_id text,
  stripe_invoice_id text,
  stripe_subscription_id text,
  status text not null default 'needs_review'
    check (status in ('needs_review','reviewed','resolved','dismissed')),
  event_summary jsonb not null default '{}'::jsonb,
  resolution_note text,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists stripe_risk_events_user_created_idx
  on public.stripe_risk_events(user_id,created_at desc);
create index if not exists stripe_risk_events_status_created_idx
  on public.stripe_risk_events(status,created_at desc);

alter table public.stripe_risk_events enable row level security;
create policy "Customers read their own billing risk notices"
  on public.stripe_risk_events for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.stripe_risk_events from anon,authenticated;
grant select on public.stripe_risk_events to authenticated;
grant all on public.stripe_risk_events to service_role;
