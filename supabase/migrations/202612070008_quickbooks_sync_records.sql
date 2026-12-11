-- Canonical QuickBooks sync snapshots, reconciliation and single-flight token refresh.
create table if not exists public.integration_sync_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  connection_id uuid not null,
  job_id uuid references public.integration_sync_jobs(id) on delete set null,
  sync_mode text not null check (sync_mode in ('initial','incremental')),
  status text not null default 'running' check (status in ('running','completed','failed')),
  source_counts jsonb not null default '{}'::jsonb,
  normalized_counts jsonb not null default '{}'::jsonb,
  quarantined_counts jsonb not null default '{}'::jsonb,
  reconciliation jsonb not null default '{}'::jsonb,
  cursor_before jsonb not null default '{}'::jsonb,
  cursor_after jsonb not null default '{}'::jsonb,
  error_message text,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint integration_sync_runs_connection_tenant_fk
    foreign key (connection_id,user_id)
    references public.integration_connections(id,user_id)
    on delete cascade
);
create index if not exists integration_sync_runs_connection_started_idx
  on public.integration_sync_runs(connection_id,started_at desc);

create table if not exists public.integration_source_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  connection_id uuid not null,
  sync_run_id uuid not null references public.integration_sync_runs(id) on delete cascade,
  entity_type text not null,
  source_record_id text not null,
  source_updated_at timestamptz,
  record_status text not null check (record_status in ('normalized','quarantined','deleted','archived')),
  normalized_data jsonb not null default '{}'::jsonb,
  source_metadata jsonb not null default '{}'::jsonb,
  source_fingerprint text not null,
  quarantine_reason text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint integration_source_records_connection_tenant_fk
    foreign key (connection_id,user_id)
    references public.integration_connections(id,user_id)
    on delete cascade,
  unique(connection_id,entity_type,source_record_id)
);
create index if not exists integration_source_records_user_entity_idx
  on public.integration_source_records(user_id,entity_type,record_status);
create index if not exists integration_source_records_sync_run_idx
  on public.integration_source_records(sync_run_id);

alter table public.integration_sync_runs enable row level security;
alter table public.integration_source_records enable row level security;
create policy "Customers read their own integration sync runs"
  on public.integration_sync_runs for select to authenticated using(auth.uid()=user_id);
create policy "Customers read their own integration source records"
  on public.integration_source_records for select to authenticated using(auth.uid()=user_id);
revoke all on public.integration_sync_runs,public.integration_source_records from anon,authenticated;
grant select on public.integration_sync_runs,public.integration_source_records to authenticated;
grant all on public.integration_sync_runs,public.integration_source_records to service_role;

alter table public.integration_connections
  add column if not exists credential_refresh_locked_at timestamptz,
  add column if not exists credential_refresh_lock_token uuid;

create or replace function public.claim_integration_credential_refresh(p_connection_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare v_token uuid;
begin
  update public.integration_connections
     set credential_refresh_locked_at=now(),
         credential_refresh_lock_token=gen_random_uuid(),
         updated_at=now()
   where id=p_connection_id
     and status='connected'
     and (credential_refresh_locked_at is null
          or credential_refresh_locked_at < now()-interval '2 minutes')
  returning credential_refresh_lock_token into v_token;
  return v_token;
end;
$$;

revoke all on function public.claim_integration_credential_refresh(uuid) from public,anon,authenticated;
grant execute on function public.claim_integration_credential_refresh(uuid) to service_role;
