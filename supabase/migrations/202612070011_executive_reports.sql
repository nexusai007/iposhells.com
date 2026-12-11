-- Private, tenant-scoped executive report artifacts.
create table if not exists public.executive_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  audit_run_id uuid not null references public.audit_runs(id) on delete cascade,
  connection_id uuid references public.integration_connections(id) on delete set null,
  sync_run_id uuid references public.integration_sync_runs(id) on delete set null,
  storage_path text not null unique,
  status text not null default 'ready' check (status in ('ready','failed')),
  report_format text not null default 'application/pdf',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists executive_reports_user_created_idx
  on public.executive_reports(user_id,created_at desc);

alter table public.executive_reports enable row level security;
create policy "Customers read their own executive reports"
  on public.executive_reports for select to authenticated using(auth.uid()=user_id);
revoke all on public.executive_reports from anon,authenticated;
grant select on public.executive_reports to authenticated;
grant all on public.executive_reports to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('executive-reports','executive-reports',false,10485760,array['application/pdf'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;
