-- Append-only source snapshots preserve versioned provenance across incremental syncs.
create table if not exists public.integration_source_record_versions (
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
  created_at timestamptz not null default now(),
  constraint integration_source_versions_connection_tenant_fk
    foreign key (connection_id,user_id)
    references public.integration_connections(id,user_id)
    on delete cascade,
  unique(connection_id,entity_type,source_record_id,source_fingerprint)
);
create index if not exists integration_source_versions_source_idx
  on public.integration_source_record_versions(connection_id,entity_type,source_record_id,created_at desc);
create index if not exists integration_source_versions_sync_run_idx
  on public.integration_source_record_versions(sync_run_id);

alter table public.integration_source_record_versions enable row level security;
create policy "Customers read their own integration source versions"
  on public.integration_source_record_versions for select to authenticated using(auth.uid()=user_id);
revoke all on public.integration_source_record_versions from anon,authenticated;
grant select on public.integration_source_record_versions to authenticated;
grant all on public.integration_source_record_versions to service_role;
