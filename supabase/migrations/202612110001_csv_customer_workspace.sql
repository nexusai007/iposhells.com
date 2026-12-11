-- Initial paid customer workspace: private CSV assets, audit results and executive PDFs.
-- Idempotent so the release can be reconciled against an already-provisioned project.

create extension if not exists pgcrypto;

create table if not exists public.customer_data_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_path text not null unique,
  original_filename text not null,
  content_type text not null default 'text/csv',
  size_bytes bigint not null check (size_bytes between 1 and 10485760),
  source_type text not null default 'csv_upload',
  status text not null default 'processing' check (status in ('processing','ready','failed')),
  created_at timestamptz not null default now(),
  processing_started_at timestamptz
);
alter table public.customer_data_assets add column if not exists processing_started_at timestamptz;
create index if not exists customer_data_assets_user_created_idx on public.customer_data_assets(user_id,created_at desc);

create table if not exists public.audit_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  data_asset_id uuid not null references public.customer_data_assets(id) on delete cascade,
  status text not null default 'running' check (status in ('queued','running','completed','failed')),
  source_type text not null default 'csv_upload',
  row_count integer,
  findings_count integer not null default 0,
  summary jsonb not null default '{}'::jsonb,
  error_message text,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists audit_runs_user_started_idx on public.audit_runs(user_id,started_at desc);

create table if not exists public.audit_findings (
  id uuid primary key default gen_random_uuid(),
  audit_run_id uuid not null references public.audit_runs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  severity text not null check (severity in ('critical','high','medium','low','info')),
  category text not null,
  title text not null,
  description text not null,
  evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_findings_run_idx on public.audit_findings(audit_run_id,severity);

create table if not exists public.audit_recommendations (
  id uuid primary key default gen_random_uuid(),
  audit_run_id uuid not null references public.audit_runs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  priority text not null check (priority in ('urgent','high','medium','low')),
  title text not null,
  description text not null,
  expected_outcome text not null,
  status text not null default 'open' check (status in ('open','in_progress','completed','dismissed')),
  created_at timestamptz not null default now()
);
create index if not exists audit_recommendations_user_status_idx on public.audit_recommendations(user_id,status);

create table if not exists public.optimization_programs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  status text not null default 'active' check (status in ('active','paused','cancelled')),
  cadence_days integer not null default 7 check (cadence_days between 1 and 90),
  last_run_at timestamptz,
  next_run_at timestamptz not null default now()+interval '7 days',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists optimization_programs_due_idx on public.optimization_programs(status,next_run_at);

create table if not exists public.automation_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists automation_events_user_created_idx on public.automation_events(user_id,created_at desc);

create table if not exists public.executive_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  audit_run_id uuid not null references public.audit_runs(id) on delete cascade,
  storage_path text not null unique,
  status text not null default 'ready' check (status in ('ready','failed')),
  report_format text not null default 'application/pdf',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists executive_reports_user_created_idx on public.executive_reports(user_id,created_at desc);

alter table public.customer_data_assets enable row level security;
alter table public.audit_runs enable row level security;
alter table public.audit_findings enable row level security;
alter table public.audit_recommendations enable row level security;
alter table public.optimization_programs enable row level security;
alter table public.automation_events enable row level security;
alter table public.executive_reports enable row level security;

drop policy if exists "Users read own data assets" on public.customer_data_assets;
create policy "Users read own data assets" on public.customer_data_assets for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists "Users read own audit runs" on public.audit_runs;
create policy "Users read own audit runs" on public.audit_runs for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists "Users read own audit findings" on public.audit_findings;
create policy "Users read own audit findings" on public.audit_findings for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists "Users read own audit recommendations" on public.audit_recommendations;
create policy "Users read own audit recommendations" on public.audit_recommendations for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists "Users read own optimization program" on public.optimization_programs;
create policy "Users read own optimization program" on public.optimization_programs for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists "Users update own optimization program" on public.optimization_programs;
create policy "Users update own optimization program" on public.optimization_programs for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
drop policy if exists "Users read own automation events" on public.automation_events;
create policy "Users read own automation events" on public.automation_events for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists "Customers read their own executive reports" on public.executive_reports;
create policy "Customers read their own executive reports" on public.executive_reports for select to authenticated using ((select auth.uid())=user_id);

revoke all on public.customer_data_assets,public.audit_runs,public.audit_findings,public.audit_recommendations,public.optimization_programs,public.automation_events,public.executive_reports from anon;
revoke all on public.customer_data_assets,public.audit_runs,public.audit_findings,public.audit_recommendations,public.optimization_programs,public.automation_events,public.executive_reports from authenticated;
grant select on public.customer_data_assets,public.audit_runs,public.audit_findings,public.audit_recommendations,public.optimization_programs,public.automation_events,public.executive_reports to authenticated;
grant update(status,cadence_days,next_run_at,updated_at) on public.optimization_programs to authenticated;
grant all on public.customer_data_assets,public.audit_runs,public.audit_findings,public.audit_recommendations,public.optimization_programs,public.automation_events,public.executive_reports to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('customer-data','customer-data',false,10485760,array['text/csv','application/vnd.ms-excel','application/csv'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('executive-reports','executive-reports',false,10485760,array['application/pdf'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "Users read own customer data files" on storage.objects;
create policy "Users read own customer data files" on storage.objects for select to authenticated
using (bucket_id='customer-data' and (storage.foldername(name))[1]=(select auth.uid())::text);

-- Report downloads are proxied through an authenticated server route and service-role lookup.
-- No direct customer storage-object read policy is granted for the executive-reports bucket.

-- Token-guarded leases for scheduled CSV optimization.
alter table public.optimization_programs
  add column if not exists lease_token uuid,
  add column if not exists lease_expires_at timestamptz,
  add column if not exists last_error text;
create index if not exists optimization_programs_lease_idx
  on public.optimization_programs(status,next_run_at,lease_expires_at);

create or replace function public.claim_due_optimization_programs(p_limit integer default 3,p_lease_seconds integer default 900)
returns table(id uuid,user_id uuid,cadence_days integer,last_run_at timestamptz,next_run_at timestamptz,lease_token uuid)
language plpgsql security definer set search_path=public
as $function$
begin
  return query
  with candidates as (
    select op.id from public.optimization_programs op
    where op.status='active' and op.next_run_at<=now()
      and (op.lease_expires_at is null or op.lease_expires_at<=now())
    order by op.next_run_at,op.created_at
    for update skip locked
    limit greatest(1,least(coalesce(p_limit,3),20))
  )
  update public.optimization_programs op
    set lease_token=gen_random_uuid(),
        lease_expires_at=now()+make_interval(secs=>greatest(60,least(coalesce(p_lease_seconds,900),3600))),
        updated_at=now()
  from candidates c where op.id=c.id
  returning op.id,op.user_id,op.cadence_days,op.last_run_at,op.next_run_at,op.lease_token;
end;
$function$;

create or replace function public.release_optimization_program_claim(
  p_program_id uuid,p_lease_token uuid,p_status text,p_next_run_at timestamptz,
  p_last_run_at timestamptz default null,p_last_error text default null
) returns boolean language plpgsql security definer set search_path=public
as $function$
begin
  if p_status not in ('active','paused','cancelled') then raise exception 'Invalid optimization status'; end if;
  update public.optimization_programs
    set status=p_status,next_run_at=coalesce(p_next_run_at,next_run_at),
        last_run_at=coalesce(p_last_run_at,last_run_at),
        last_error=case when p_status='active' then left(p_last_error,500) else null end,
        lease_token=null,lease_expires_at=null,updated_at=now()
  where id=p_program_id and lease_token=p_lease_token and lease_expires_at>now();
  return found;
end;
$function$;

revoke all on function public.claim_due_optimization_programs(integer,integer) from public,anon,authenticated;
revoke all on function public.release_optimization_program_claim(uuid,uuid,text,timestamptz,timestamptz,text) from public,anon,authenticated;
grant execute on function public.claim_due_optimization_programs(integer,integer) to service_role;
grant execute on function public.release_optimization_program_claim(uuid,uuid,text,timestamptz,timestamptz,text) to service_role;
