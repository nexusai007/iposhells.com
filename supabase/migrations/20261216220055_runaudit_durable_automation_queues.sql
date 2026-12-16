-- Durable automation foundation: provider connections, sync jobs, and notification outbox.
-- OAuth tokens/secrets must live in a managed secret store; only opaque references are stored here.

create table if not exists public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  external_account_id text,
  display_name text,
  status text not null default 'pending'
    check (status in ('pending','connected','reauthorization_required','error','disabled')),
  granted_scopes text[] not null default '{}',
  credential_secret_ref text,
  cursor jsonb not null default '{}'::jsonb,
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, provider, external_account_id),
  unique(id, user_id)
);
create index if not exists integration_connections_user_status_idx
  on public.integration_connections(user_id,status);

create table if not exists public.integration_sync_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  connection_id uuid not null,
  job_type text not null default 'incremental_sync',
  status text not null default 'queued'
    check (status in ('queued','processing','succeeded','retrying','dead_letter','cancelled')),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 8 check (max_attempts between 1 and 20),
  run_after timestamptz not null default now(),
  locked_at timestamptz,
  lock_token uuid,
  idempotency_key text not null,
  payload jsonb not null default '{}'::jsonb,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(connection_id,idempotency_key),
  constraint integration_sync_jobs_connection_tenant_fk
    foreign key (connection_id,user_id)
    references public.integration_connections(id,user_id)
    on delete cascade
);
create index if not exists integration_sync_jobs_ready_idx
  on public.integration_sync_jobs(status,run_after,created_at);

create table if not exists public.automation_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,
  channel text not null check (channel in ('email','in_app')),
  destination text,
  template_key text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued'
    check (status in ('queued','processing','sent','retrying','dead_letter')),
  attempts integer not null default 0 check (attempts >= 0),
  run_after timestamptz not null default now(),
  lock_token uuid,
  locked_at timestamptz,
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists automation_outbox_ready_idx
  on public.automation_outbox(status,run_after,created_at);

alter table public.integration_connections enable row level security;
alter table public.integration_sync_jobs enable row level security;
alter table public.automation_outbox enable row level security;

create policy "Customers read their own integrations"
  on public.integration_connections for select to authenticated
  using (auth.uid() = user_id);
create policy "Customers read their own sync jobs"
  on public.integration_sync_jobs for select to authenticated
  using (auth.uid() = user_id);
create policy "Customers read their own notification history"
  on public.automation_outbox for select to authenticated
  using (auth.uid() = user_id);

revoke all on public.integration_connections from anon,authenticated;
revoke all on public.integration_sync_jobs from anon,authenticated;
revoke all on public.automation_outbox from anon,authenticated;
grant select on public.integration_connections to authenticated;
grant select on public.integration_sync_jobs to authenticated;
grant select on public.automation_outbox to authenticated;
grant all on public.integration_connections to service_role;
grant all on public.integration_sync_jobs to service_role;
grant all on public.automation_outbox to service_role;

-- Atomic worker claim prevents two cron invocations from processing the same job.
create or replace function public.claim_integration_sync_jobs(p_limit integer default 5)
returns setof public.integration_sync_jobs
language sql
security definer
set search_path = public
as $$
  with candidates as (
    select id from public.integration_sync_jobs
    where status in ('queued','retrying')
      and run_after <= now()
      and (locked_at is null or locked_at < now() - interval '10 minutes')
    order by run_after,created_at
    for update skip locked
    limit greatest(1,least(p_limit,20))
  )
  update public.integration_sync_jobs j
    set status='processing', attempts=j.attempts+1,
        locked_at=now(), lock_token=gen_random_uuid(), updated_at=now()
  from candidates c
  where j.id=c.id
  returning j.*;
$$;
revoke all on function public.claim_integration_sync_jobs(integer) from public,anon,authenticated;
grant execute on function public.claim_integration_sync_jobs(integer) to service_role;

create or replace function public.claim_automation_outbox(p_limit integer default 20)
returns setof public.automation_outbox
language sql
security definer
set search_path = public
as $$
  with candidates as (
    select id from public.automation_outbox
    where status in ('queued','retrying')
      and run_after <= now()
      and (locked_at is null or locked_at < now() - interval '10 minutes')
    order by run_after,created_at
    for update skip locked
    limit greatest(1,least(p_limit,50))
  )
  update public.automation_outbox o
    set status='processing', attempts=o.attempts+1,
        locked_at=now(), lock_token=gen_random_uuid(), updated_at=now()
  from candidates c
  where o.id=c.id
  returning o.*;
$$;
revoke all on function public.claim_automation_outbox(integer) from public,anon,authenticated;
grant execute on function public.claim_automation_outbox(integer) to service_role;
