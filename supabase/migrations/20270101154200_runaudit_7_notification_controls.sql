-- RunAudit 7.0 customer notification preferences and idempotent delivery ledger.
create table if not exists public.customer_notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  opportunity_alerts_enabled boolean not null default true,
  monthly_summary_enabled boolean not null default true,
  source_disconnect_alerts_enabled boolean not null default true,
  quiet_hours_start time,
  quiet_hours_end time,
  timezone text not null default 'UTC',
  reminder_cooldown_hours integer not null default 72 check (reminder_cooldown_hours between 24 and 168),
  updated_at timestamptz not null default now(),
  constraint customer_notification_preferences_timezone_check check (length(trim(timezone)) between 1 and 80),
  constraint customer_notification_preferences_quiet_hours_pair check (
    (quiet_hours_start is null and quiet_hours_end is null) or
    (quiet_hours_start is not null and quiet_hours_end is not null)
  )
);
alter table public.customer_notification_preferences enable row level security;
revoke all on public.customer_notification_preferences from anon, authenticated;
grant all on public.customer_notification_preferences to service_role;

create table if not exists public.customer_notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  notification_type text not null check (notification_type in (
    'first_report_ready','opportunity_alert','monthly_summary','source_disconnected',
    'billing_payment_failed','security_notice'
  )),
  dedupe_key text not null check (length(trim(dedupe_key)) between 1 and 240),
  status text not null default 'queued' check (status in ('queued','sent','failed','suppressed')),
  suppression_reason text,
  scheduled_at timestamptz not null default now(),
  sent_at timestamptz,
  provider_message_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index if not exists customer_notification_deliveries_due_idx
  on public.customer_notification_deliveries(status, scheduled_at)
  where status = 'queued';
create index if not exists customer_notification_deliveries_user_type_idx
  on public.customer_notification_deliveries(user_id, notification_type, created_at desc);
alter table public.customer_notification_deliveries enable row level security;
revoke all on public.customer_notification_deliveries from anon, authenticated;
grant all on public.customer_notification_deliveries to service_role;
